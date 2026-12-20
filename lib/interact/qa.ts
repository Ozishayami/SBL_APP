/**
 * Session Q&A: attendees ask and upvote; organisers moderate.
 * Pure logic (no storage, no I/O) so it can be tested and reused by any store.
 */

export type QuestionStatus = "pending" | "approved" | "answered" | "hidden";

export type Question = {
  id: string;
  sessionId: string;
  text: string;
  name: string | null;    // null = anonymous
  deviceId: string;       // author (never sent to other attendees)
  status: QuestionStatus;
  voters: string[];       // device ids
  pinned: boolean;        // "now answering"
  createdAt: number;
  answeredAt?: number;
};

export type QaSettings = { moderated: boolean; open: boolean };
export type QaBoard = { settings: QaSettings; questions: Question[] };

export const MAX_TEXT = 280;
export const MAX_NAME = 40;
export const RATE = { count: 5, windowMs: 5 * 60_000 };

export const newBoard = (settings: Partial<QaSettings> = {}): QaBoard => ({ settings: { moderated: true, open: true, ...settings }, questions: [] });

export const DEVICE_RE = /^[a-z0-9-]{16,64}$/i;

export type AskResult = { ok: true; question: Question } | { ok: false; error: string; status: number };

export function ask(board: QaBoard, input: { sessionId: string; text: unknown; name?: unknown; deviceId: string }, now = Date.now(), id = `q_${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`): AskResult {
  if (!board.settings.open) return { ok: false, error: "Questions are closed for this session.", status: 403 };
  if (typeof input.text !== "string") return { ok: false, error: "Question text required.", status: 400 };
  const text = input.text.replace(/\s+/g, " ").trim();
  if (text.length < 3) return { ok: false, error: "Question is too short.", status: 400 };
  if (text.length > MAX_TEXT) return { ok: false, error: `Keep it under ${MAX_TEXT} characters.`, status: 400 };
  const name = typeof input.name === "string" && input.name.trim() ? input.name.trim().slice(0, MAX_NAME) : null;
  const recent = board.questions.filter(q => q.deviceId === input.deviceId && now - q.createdAt < RATE.windowMs);
  if (recent.length >= RATE.count) return { ok: false, error: "You've asked several questions just now. Please wait a few minutes.", status: 429 };
  if (board.questions.some(q => q.deviceId === input.deviceId && q.text.toLowerCase() === text.toLowerCase())) return { ok: false, error: "You already asked this.", status: 409 };
  const question: Question = { id, sessionId: input.sessionId, text, name, deviceId: input.deviceId, status: board.settings.moderated ? "pending" : "approved", voters: [], pinned: false, createdAt: now };
  board.questions.push(question);
  return { ok: true, question };
}

/** Toggle an upvote. Only visible (approved/answered) questions can be voted on; not your own. */
export function vote(board: QaBoard, questionId: string, deviceId: string): Question | null {
  const q = board.questions.find(x => x.id === questionId);
  if (!q || (q.status !== "approved" && q.status !== "answered") || q.deviceId === deviceId) return null;
  q.voters = q.voters.includes(deviceId) ? q.voters.filter(v => v !== deviceId) : [...q.voters, deviceId];
  return q;
}

export type ModAction = "approve" | "hide" | "answered" | "reopen" | "pin" | "unpin";

export function moderate(board: QaBoard, questionId: string, action: ModAction, now = Date.now()): Question | null {
  const q = board.questions.find(x => x.id === questionId);
  if (!q) return null;
  switch (action) {
    case "approve": q.status = "approved"; break;
    case "hide": q.status = "hidden"; q.pinned = false; break;
    case "answered": q.status = "answered"; q.pinned = false; q.answeredAt = now; break;
    case "reopen": q.status = "approved"; q.answeredAt = undefined; break;
    case "pin":
      if (q.status === "hidden" || q.status === "pending") q.status = "approved";
      board.questions.forEach(x => { x.pinned = false; });
      q.pinned = true;
      break;
    case "unpin": q.pinned = false; break;
  }
  return q;
}

export type PublicQuestion = {
  id: string; text: string; name: string | null; status: QuestionStatus;
  votes: number; voted: boolean; mine: boolean; pinned: boolean; createdAt: number;
};

const toPublic = (q: Question, deviceId: string): PublicQuestion => ({
  id: q.id, text: q.text, name: q.name, status: q.status, votes: q.voters.length,
  voted: q.voters.includes(deviceId), mine: q.deviceId === deviceId, pinned: q.pinned, createdAt: q.createdAt,
});

/**
 * What one attendee sees: approved and answered questions, plus their own
 * pending ones. Hidden questions and other people's pending ones are never sent.
 */
export function attendeeView(board: QaBoard, deviceId: string) {
  const visible = board.questions.filter(q => q.status === "approved" || q.status === "answered" || (q.deviceId === deviceId && q.status === "pending"));
  return { settings: board.settings, questions: visible.map(q => toPublic(q, deviceId)) };
}

/** Organiser view: everything, without device ids. */
export function organiserView(board: QaBoard) {
  return { settings: board.settings, questions: board.questions.map(q => ({ ...toPublic(q, ""), mine: false })) };
}

export function sortQuestions<T extends { pinned: boolean; votes: number; createdAt: number; status: QuestionStatus }>(list: T[], by: "top" | "new"): T[] {
  return [...list].sort((a, b) =>
    Number(b.pinned) - Number(a.pinned) ||
    Number(a.status === "answered") - Number(b.status === "answered") ||
    (by === "top" ? b.votes - a.votes : 0) ||
    b.createdAt - a.createdAt);
}
