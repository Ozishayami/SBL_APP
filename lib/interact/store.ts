import "server-only";
import { newBoard, type QaBoard } from "./qa";
import { newGame, tick, type Game } from "./quiz";
import { DEVICE_RE } from "./qa";

/**
 * Live Q&A boards and quiz games.
 *
 * MEMORY ONLY for now: fine for local development and a single server, but on
 * Vercel each instance has its own memory, so attendees can see different
 * state, and everything resets on redeploy. The Supabase store (tables in
 * supabase/migrations/0002_interact.sql) replaces this before real events.
 */
const g = globalThis as unknown as { __qa?: Map<string, QaBoard>; __games?: Map<string, Game> };
const boards = (g.__qa ??= new Map());
const games = (g.__games ??= new Map());

export const interactPersistent = () => false;

export function board(sessionId: string): QaBoard {
  let b = boards.get(sessionId);
  if (!b) { b = newBoard(); boards.set(sessionId, b); }
  return b;
}

export function game(quizId: string): Game {
  let gm = games.get(quizId);
  if (!gm) { gm = newGame(quizId); games.set(quizId, gm); }
  tick(gm);
  return gm;
}

/** Anonymous per-device id sent by the app in the x-device-id header. */
export function deviceId(req: Request): string | null {
  const id = req.headers.get("x-device-id") ?? "";
  return DEVICE_RE.test(id) ? id : null;
}
