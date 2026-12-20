/**
 * Live quiz game (quick-fire multiple choice with a leaderboard).
 * Pure logic: phases, timing, scoring, and what each screen is allowed to see.
 * The server clock is the only clock that counts for timing and scoring.
 */

export type QuizQuestion = { text: string; options: string[]; correct: number; seconds: number };
export type Quiz = { id: string; sessionId: string; title: string; questions: QuizQuestion[] };

export type Phase = "lobby" | "question" | "reveal" | "leaderboard" | "final";

export type Answer = { option: number; at: number; points: number; correct: boolean };
export type Player = { deviceId: string; nickname: string; joinedAt: number; score: number; streak: number; answers: Record<number, Answer> };

export type Game = {
  quizId: string;
  phase: Phase;
  index: number;          // current question (-1 in lobby)
  startedAt: number;      // when the current question opened (server ms)
  endsAt: number;
  players: Record<string, Player>;
};

export const MAX_POINTS = 1000;
export const NICK_MAX = 20;
export const MAX_PLAYERS = 1000;

export const newGame = (quizId: string): Game => ({ quizId, phase: "lobby", index: -1, startedAt: 0, endsAt: 0, players: {} });

/** Correct answers earn 500–1000 points: faster answers earn more. */
export function points(correct: boolean, elapsedMs: number, limitMs: number): number {
  if (!correct) return 0;
  const frac = Math.min(Math.max(elapsedMs / limitMs, 0), 1);
  return Math.round(MAX_POINTS * (1 - frac / 2));
}

export type Result<T = undefined> = { ok: true; value?: T } | { ok: false; error: string; status: number };

const BAD_WORDS = /\b(fuck|shit|bitch|cunt|nigg)/i;

export function join(game: Game, deviceId: string, nicknameRaw: unknown, now = Date.now()): Result<Player> {
  if (typeof nicknameRaw !== "string") return { ok: false, error: "Nickname required.", status: 400 };
  const nickname = nicknameRaw.replace(/\s+/g, " ").trim().slice(0, NICK_MAX);
  if (nickname.length < 2) return { ok: false, error: "Nickname must be at least 2 characters.", status: 400 };
  if (BAD_WORDS.test(nickname)) return { ok: false, error: "Please choose another nickname.", status: 400 };
  if (game.phase === "final") return { ok: false, error: "This quiz has finished.", status: 409 };
  const existing = game.players[deviceId];
  const taken = Object.values(game.players).some(p => p.deviceId !== deviceId && p.nickname.toLowerCase() === nickname.toLowerCase());
  if (taken) return { ok: false, error: "That nickname is taken.", status: 409 };
  if (!existing && Object.keys(game.players).length >= MAX_PLAYERS) return { ok: false, error: "This quiz is full.", status: 409 };
  const player = existing ? { ...existing, nickname } : { deviceId, nickname, joinedAt: now, score: 0, streak: 0, answers: {} };
  game.players[deviceId] = player;
  return { ok: true, value: player };
}

/** Accepts one answer per player per question, only while the question is open. */
export function answer(game: Game, quiz: Quiz, deviceId: string, index: unknown, option: unknown, now = Date.now()): Result<Answer> {
  const player = game.players[deviceId];
  if (!player) return { ok: false, error: "Join the quiz first.", status: 403 };
  if (game.phase !== "question" || index !== game.index) return { ok: false, error: "This question is closed.", status: 409 };
  if (now > game.endsAt) return { ok: false, error: "Time's up.", status: 409 };
  const q = quiz.questions[game.index];
  if (typeof option !== "number" || !Number.isInteger(option) || option < 0 || option >= q.options.length) return { ok: false, error: "Invalid option.", status: 400 };
  if (player.answers[game.index]) return { ok: false, error: "You already answered.", status: 409 };
  const correct = option === q.correct;
  const pts = points(correct, now - game.startedAt, q.seconds * 1000);
  const a: Answer = { option, at: now, points: pts, correct };
  player.answers[game.index] = a;
  player.score += pts;
  player.streak = correct ? player.streak + 1 : 0;
  return { ok: true, value: a };
}

export type HostAction = "start" | "reveal" | "leaderboard" | "next" | "end" | "reset";

/** Organiser controls. Returns an error string if the action doesn't fit the phase. */
export function host(game: Game, quiz: Quiz, action: HostAction, now = Date.now()): Result {
  const open = (i: number) => {
    game.phase = "question"; game.index = i; game.startedAt = now; game.endsAt = now + quiz.questions[i].seconds * 1000;
  };
  switch (action) {
    case "start":
      if (game.phase !== "lobby") return { ok: false, error: "Already started.", status: 409 };
      if (!quiz.questions.length) return { ok: false, error: "This quiz has no questions.", status: 409 };
      open(0); return { ok: true };
    case "reveal":
      if (game.phase !== "question") return { ok: false, error: "No open question.", status: 409 };
      game.phase = "reveal"; game.endsAt = Math.min(game.endsAt, now);
      // Players who didn't answer lose their streak.
      Object.values(game.players).forEach(p => { if (!p.answers[game.index]) p.streak = 0; });
      return { ok: true };
    case "leaderboard":
      if (game.phase !== "reveal") return { ok: false, error: "Reveal the answer first.", status: 409 };
      game.phase = "leaderboard"; return { ok: true };
    case "next":
      if (game.phase !== "reveal" && game.phase !== "leaderboard") return { ok: false, error: "Reveal the answer first.", status: 409 };
      if (game.index + 1 >= quiz.questions.length) { game.phase = "final"; return { ok: true }; }
      open(game.index + 1); return { ok: true };
    case "end":
      game.phase = "final"; return { ok: true };
    case "reset":
      Object.assign(game, newGame(game.quizId)); return { ok: true };
  }
}

/** Close the question automatically once time is up (called on every read). */
export function tick(game: Game, now = Date.now()) {
  if (game.phase === "question" && now > game.endsAt + 500) {
    game.phase = "reveal";
    Object.values(game.players).forEach(p => { if (!p.answers[game.index]) p.streak = 0; });
  }
}

export const leaderboard = (game: Game) =>
  Object.values(game.players)
    .sort((a, b) => b.score - a.score || a.joinedAt - b.joinedAt)
    .map((p, i) => ({ rank: i + 1, nickname: p.nickname, score: p.score, streak: p.streak, deviceId: p.deviceId }));

const counts = (game: Game, quiz: Quiz) => {
  const q = quiz.questions[game.index];
  const c = q ? q.options.map(() => 0) : [];
  Object.values(game.players).forEach(p => { const a = p.answers[game.index]; if (a) c[a.option]++; });
  return c;
};

/** Player screen: the correct answer is only included after the reveal. */
export function playerView(game: Game, quiz: Quiz, deviceId: string, now = Date.now()) {
  const me = game.players[deviceId];
  const q = game.index >= 0 ? quiz.questions[game.index] : undefined;
  const revealed = game.phase !== "question";
  const board = leaderboard(game);
  const mine = board.find(r => r.deviceId === deviceId);
  return {
    now,
    title: quiz.title,
    phase: game.phase,
    index: game.index,
    total: quiz.questions.length,
    endsAt: game.endsAt,
    players: board.length,
    question: q && game.phase !== "lobby" && game.phase !== "final" ? {
      text: q.text, options: q.options, seconds: q.seconds,
      correct: revealed ? q.correct : undefined,
      counts: revealed ? counts(game, quiz) : undefined,
    } : undefined,
    me: me ? {
      nickname: me.nickname, score: me.score, streak: me.streak, rank: mine?.rank ?? null,
      answer: game.index >= 0 && me.answers[game.index] ? {
        option: me.answers[game.index].option,
        ...(revealed ? { correct: me.answers[game.index].correct, points: me.answers[game.index].points } : {}),
      } : null,
    } : null,
    top: game.phase === "leaderboard" || game.phase === "final" ? board.slice(0, 5).map(({ deviceId: _d, ...r }) => r) : undefined,
  };
}

/** Host / big-screen view: live answer counts, never device ids. */
export function hostView(game: Game, quiz: Quiz, now = Date.now()) {
  const q = game.index >= 0 ? quiz.questions[game.index] : undefined;
  const answered = q ? Object.values(game.players).filter(p => p.answers[game.index]).length : 0;
  return {
    now, title: quiz.title, phase: game.phase, index: game.index, total: quiz.questions.length, endsAt: game.endsAt,
    players: Object.values(game.players).map(p => p.nickname),
    answered,
    question: q ? { text: q.text, options: q.options, seconds: q.seconds, correct: q.correct, counts: counts(game, quiz) } : undefined,
    top: leaderboard(game).slice(0, 10).map(({ deviceId: _d, ...r }) => r),
  };
}

/**
 * Recompute every player's score and streak from their answers. Used when a game
 * is loaded from the database, where only answers are stored (never totals), so
 * concurrent answers can't overwrite each other's scores.
 */
export function rebuildScores(game: Game) {
  for (const p of Object.values(game.players)) {
    let score = 0, streak = 0;
    for (let i = 0; i <= game.index; i++) {
      const a = p.answers[i];
      const closed = i < game.index || game.phase !== "question";
      if (a) { score += a.points; streak = a.correct ? streak + 1 : 0; }
      else if (closed) streak = 0;
    }
    p.score = score; p.streak = streak;
  }
  return game;
}
