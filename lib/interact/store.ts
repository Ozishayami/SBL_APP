import "server-only";
import { ask, moderate, newBoard, vote, type AskResult, type ModAction, type QaBoard, type QaSettings, type Question, DEVICE_RE } from "./qa";
import { answer, host, join, newGame, rebuildScores, tick, MAX_PLAYERS, type Game, type HostAction, type Player, type Quiz, type Result } from "./quiz";
import { appwriteEnabled, createRow, deleteRow, deleteRows, getRow, isConflict, listRows, Q, rowId, updateRow, upsertRow, type Row } from "../appwrite";

/**
 * Q&A boards and quiz games.
 *
 * - Appwrite (database "sbl") when APPWRITE_PROJECT_ID and APPWRITE_API_KEY are set.
 *   Votes, players and answers are one row each with a deterministic id, so two
 *   phones writing at once can't overwrite each other; scores are derived from answers.
 *   Reads are cached for under a second per server instance, so hundreds of phones
 *   polling turn into roughly one database read per second per instance.
 * - Otherwise server memory: local development only.
 */
export const interactPersistent = appwriteEnabled;

/** Anonymous per-device id sent by the app in the x-device-id header. */
export function deviceId(req: Request): string | null {
  const id = req.headers.get("x-device-id") ?? "";
  return DEVICE_RE.test(id) ? id : null;
}

const CACHE_MS = 800;
type G = { __qa?: Map<string, QaBoard>; __games?: Map<string, Game>; __cache?: Map<string, { at: number; value: Promise<unknown> }> };
const g = globalThis as unknown as G;
const memBoards = (g.__qa ??= new Map());
const memGames = (g.__games ??= new Map());
const cache = (g.__cache ??= new Map());

function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value as Promise<T>;
  const value = load();
  cache.set(key, { at: Date.now(), value });
  value.catch(() => cache.delete(key));
  return value;
}
const invalidate = (key: string) => cache.delete(key);

/* ------------------------------- Q&A ------------------------------- */

type QRow = Row & { session_id: string; text: string; name: string | null; device_id: string; status: Question["status"]; pinned: boolean; created_ms: number; answered_ms: number | null };
type VRow = Row & { question_id: string; device_id: string };

async function loadBoard(sessionId: string): Promise<QaBoard> {
  const [s, qs, vs] = await Promise.all([
    getRow<Row & QaSettings>("qa_settings", sessionId),
    listRows<QRow>("qa_questions", [Q.equal("session_id", sessionId)]),
    listRows<VRow>("qa_votes", [Q.equal("session_id", sessionId)]),
  ]);
  const board = newBoard(s ? { moderated: s.moderated, open: s.open } : {});
  const voters = new Map<string, string[]>();
  vs.forEach(v => voters.set(v.question_id, [...(voters.get(v.question_id) ?? []), v.device_id]));
  board.questions = qs.map(r => ({
    id: r.$id, sessionId: r.session_id, text: r.text, name: r.name ?? null, deviceId: r.device_id, status: r.status,
    voters: voters.get(r.$id) ?? [], pinned: r.pinned, createdAt: Number(r.created_ms), ...(r.answered_ms ? { answeredAt: Number(r.answered_ms) } : {}),
  }));
  return board;
}

/** Board for reading (cached briefly). */
export function readBoard(sessionId: string): Promise<QaBoard> {
  if (!appwriteEnabled()) return Promise.resolve(memBoard(sessionId));
  return cached(`qa:${sessionId}`, () => loadBoard(sessionId));
}
function memBoard(sessionId: string) {
  let b = memBoards.get(sessionId);
  if (!b) { b = newBoard(); memBoards.set(sessionId, b); }
  return b;
}

const questionData = (q: Question) => ({ session_id: q.sessionId, text: q.text, name: q.name, device_id: q.deviceId, status: q.status, pinned: q.pinned, created_ms: q.createdAt, answered_ms: q.answeredAt ?? null });

export async function qaAsk(sessionId: string, input: { text: unknown; name?: unknown; deviceId: string }): Promise<AskResult> {
  if (!appwriteEnabled()) return ask(memBoard(sessionId), { sessionId, ...input });
  const board = await loadBoard(sessionId); // fresh: rate limit and duplicate checks
  const r = ask(board, { sessionId, ...input });
  if (r.ok) { await createRow("qa_questions", r.question.id, questionData(r.question)); invalidate(`qa:${sessionId}`); }
  return r;
}

export async function qaVote(sessionId: string, questionId: string, dev: string): Promise<{ voted: boolean } | null> {
  if (!appwriteEnabled()) { const q = vote(memBoard(sessionId), questionId, dev); return q && { voted: q.voters.includes(dev) }; }
  const [row, existing] = await Promise.all([getRow<QRow>("qa_questions", questionId), getRow<VRow>("qa_votes", rowId(questionId, dev))]);
  if (!row || row.session_id !== sessionId) return null;
  const board = newBoard();
  board.questions = [{ id: row.$id, sessionId, text: row.text, name: row.name, deviceId: row.device_id, status: row.status, voters: existing ? [dev] : [], pinned: row.pinned, createdAt: Number(row.created_ms) }];
  const q = vote(board, questionId, dev);
  if (!q) return null;
  const voted = q.voters.includes(dev);
  if (voted) await createRow("qa_votes", rowId(questionId, dev), { question_id: questionId, session_id: sessionId, device_id: dev }).catch(e => { if (!isConflict(e)) throw e; });
  else await deleteRow("qa_votes", rowId(questionId, dev));
  invalidate(`qa:${sessionId}`);
  return { voted };
}

export async function qaModerate(sessionId: string, questionId: string, action: ModAction): Promise<Question | null> {
  if (!appwriteEnabled()) return moderate(memBoard(sessionId), questionId, action);
  const board = await loadBoard(sessionId);
  const before = new Map(board.questions.map(q => [q.id, JSON.stringify(questionData(q))]));
  const q = moderate(board, questionId, action);
  if (!q) return null;
  await Promise.all(board.questions
    .filter(x => before.get(x.id) !== JSON.stringify(questionData(x)))
    .map(x => updateRow("qa_questions", x.id, { status: x.status, pinned: x.pinned, answered_ms: x.answeredAt ?? null })));
  invalidate(`qa:${sessionId}`);
  return q;
}

export async function qaSetSettings(sessionId: string, patch: Partial<QaSettings>): Promise<QaSettings> {
  const current = (await (appwriteEnabled() ? loadBoard(sessionId) : readBoard(sessionId))).settings;
  const next = { ...current, ...patch };
  if (!appwriteEnabled()) { memBoard(sessionId).settings = next; return next; }
  await upsertRow("qa_settings", sessionId, next);
  invalidate(`qa:${sessionId}`);
  return next;
}

/* ------------------------------ Quizzes ------------------------------ */

type GRow = Row & { phase: Game["phase"]; idx: number; started_ms: number; ends_ms: number };
type PRow = Row & { quiz_id: string; device_id: string; nickname: string; joined_ms: number };
type ARow = Row & { quiz_id: string; device_id: string; idx: number; option: number; points: number; correct: boolean; at_ms: number };

const gameFrom = (quizId: string, r: GRow | null): Game => r
  ? { quizId, phase: r.phase, index: Number(r.idx), startedAt: Number(r.started_ms), endsAt: Number(r.ends_ms), players: {} }
  : newGame(quizId);
const playerFrom = (r: PRow): Player => ({ deviceId: r.device_id, nickname: r.nickname, joinedAt: Number(r.joined_ms), score: 0, streak: 0, answers: {} });
const gameData = (gm: Game) => ({ phase: gm.phase, idx: gm.index, started_ms: gm.startedAt, ends_ms: gm.endsAt });

async function loadGame(quizId: string): Promise<Game> {
  const [gr, ps, as] = await Promise.all([
    getRow<GRow>("quiz_games", quizId),
    listRows<PRow>("quiz_players", [Q.equal("quiz_id", quizId)]),
    listRows<ARow>("quiz_answers", [Q.equal("quiz_id", quizId)]),
  ]);
  const gm = gameFrom(quizId, gr);
  ps.forEach(p => { gm.players[p.device_id] = playerFrom(p); });
  as.forEach(a => { const p = gm.players[a.device_id]; if (p) p.answers[a.idx] = { option: a.option, at: Number(a.at_ms), points: a.points, correct: a.correct }; });
  return rebuildScores(gm);
}

function memGame(quizId: string) {
  let gm = memGames.get(quizId);
  if (!gm) { gm = newGame(quizId); memGames.set(quizId, gm); }
  return gm;
}

/** Full game state for reading (cached briefly). Closes the question when time is up. */
export async function readGame(quizId: string): Promise<Game> {
  if (!appwriteEnabled()) { const gm = memGame(quizId); tick(gm); return gm; }
  const gm = structuredClone(await cached(`quiz:${quizId}`, () => loadGame(quizId)));
  const phase = gm.phase;
  tick(gm);
  if (gm.phase !== phase) {
    rebuildScores(gm);
    // Idempotent: any instance may write the same auto-reveal.
    updateRow("quiz_games", quizId, { phase: gm.phase }).then(() => invalidate(`quiz:${quizId}`)).catch(console.error);
  }
  return gm;
}

export async function quizJoin(quizId: string, dev: string, nickname: unknown): Promise<Result<Player>> {
  if (!appwriteEnabled()) return join(memGame(quizId), dev, nickname);
  const [gr, mine, all] = await Promise.all([getRow<GRow>("quiz_games", quizId), getRow<PRow>("quiz_players", rowId(quizId, dev)), readGame(quizId)]);
  if (!mine && Object.keys(all.players).length >= MAX_PLAYERS) return { ok: false, error: "This quiz is full.", status: 409 };
  const gm = gameFrom(quizId, gr);
  if (mine) gm.players[dev] = playerFrom(mine);
  const r = join(gm, dev, nickname); // nickname rules; uniqueness is enforced by the database index
  if (!r.ok) return r;
  const p = r.value!;
  try {
    const data = { quiz_id: quizId, device_id: dev, nickname: p.nickname, nickname_lc: p.nickname.toLowerCase(), joined_ms: p.joinedAt };
    if (mine) await updateRow("quiz_players", mine.$id, { nickname: data.nickname, nickname_lc: data.nickname_lc });
    else await createRow("quiz_players", rowId(quizId, dev), data);
  } catch (e) {
    if (isConflict(e)) return { ok: false, error: "That nickname is taken.", status: 409 };
    throw e;
  }
  invalidate(`quiz:${quizId}`);
  return r;
}

export async function quizAnswer(quiz: Quiz, dev: string, index: unknown, option: unknown): Promise<Result<unknown>> {
  if (!appwriteEnabled()) return answer(memGame(quiz.id), quiz, dev, index, option);
  const [gr, mine] = await Promise.all([getRow<GRow>("quiz_games", quiz.id), getRow<PRow>("quiz_players", rowId(quiz.id, dev))]);
  const gm = gameFrom(quiz.id, gr);
  if (mine) gm.players[dev] = playerFrom(mine);
  const r = answer(gm, quiz, dev, index, option); // timing and validity, checked on fresh game state
  if (!r.ok) return r;
  const a = r.value!;
  try {
    await createRow("quiz_answers", rowId(quiz.id, dev, gm.index), { quiz_id: quiz.id, device_id: dev, idx: gm.index, option: a.option, points: a.points, correct: a.correct, at_ms: a.at });
  } catch (e) {
    if (isConflict(e)) return { ok: false, error: "You already answered.", status: 409 };
    throw e;
  }
  invalidate(`quiz:${quiz.id}`);
  return { ok: true };
}

export async function quizHost(quiz: Quiz, action: HostAction): Promise<{ result: Result; game: Game }> {
  if (!appwriteEnabled()) { const gm = memGame(quiz.id); tick(gm); return { result: host(gm, quiz, action), game: gm }; }
  const gm = await loadGame(quiz.id);
  tick(gm);
  const result = host(gm, quiz, action);
  if (result.ok) {
    if (action === "reset") {
      await Promise.all([deleteRows("quiz_players", [Q.equal("quiz_id", quiz.id)]), deleteRows("quiz_answers", [Q.equal("quiz_id", quiz.id)])]);
    }
    await upsertRow("quiz_games", quiz.id, gameData(gm));
    rebuildScores(gm);
    invalidate(`quiz:${quiz.id}`);
  }
  return { result, game: gm };
}
