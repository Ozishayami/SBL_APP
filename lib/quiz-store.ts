import "server-only";
import { randomBytes } from "node:crypto";
import { appwriteEnabled, deleteRow, getRow, listRows, upsertRow, type Row } from "@/lib/appwrite";
import { isSampleProgramme, type QuizSummary } from "@/lib/data";
import type { Quiz, QuizQuestion } from "@/lib/interact/quiz";
import { getSampleQuiz } from "@/lib/interact/sample-quizzes";

/**
 * Organiser-written quizzes (table `quizzes`: session_id, data = JSON {title, questions}).
 * Full quizzes (with answers) never leave the server; phones get QuizSummary only.
 */
export type QuizRow = Row & { session_id?: string | null; data: string; updated_ms?: number };

const mem = new Map<string, QuizRow>();
export const SECONDS = [10, 15, 20, 30, 45, 60];
export const MAX_QUESTIONS = 50;

const parse = (r: QuizRow): Quiz => {
  const d = (() => { try { return JSON.parse(r.data) as { title?: string; questions?: QuizQuestion[] }; } catch { return {}; } })();
  return { id: r.$id, sessionId: r.session_id ?? "", title: d.title ?? "Quiz", questions: d.questions ?? [] };
};

export const listQuizRows = async (): Promise<QuizRow[]> => appwriteEnabled() ? listRows<QuizRow>("quizzes", []) : [...mem.values()];

export const summaries = (rows: QuizRow[]): QuizSummary[] =>
  rows.sort((a, b) => (a.updated_ms ?? 0) - (b.updated_ms ?? 0))
    .map(parse).map(q => ({ id: q.id, sessionId: q.sessionId, title: q.title, count: q.questions.length }));

/** A quiz with its answers (server only): organiser quizzes, or the sample one while the sample programme shows. */
const cache = new Map<string, { at: number; q: Quiz | null }>();
export async function getQuizFull(id: string): Promise<Quiz | null> {
  if (!/^[\w-]{1,40}$/.test(id)) return null;
  const c = cache.get(id);
  if (c && Date.now() - c.at < 5000 && c.q) return c.q; // players poll every second
  const r = appwriteEnabled() ? await getRow<QuizRow>("quizzes", id) : mem.get(id) ?? null;
  if (r) { const q = parse(r); cache.set(id, { at: Date.now(), q }); return q; }
  return isSampleProgramme ? getSampleQuiz(id) ?? null : null;
}

type Clean = { ok: true; value: Omit<Quiz, "id"> } | { ok: false; error: string };

export function cleanQuiz(b: Record<string, unknown>, sessionIds: Set<string>): Clean {
  const title = typeof b.title === "string" ? b.title.trim().slice(0, 120) : "";
  if (!title) return { ok: false, error: "Give the quiz a title." };
  const sessionId = typeof b.sessionId === "string" && sessionIds.has(b.sessionId) ? b.sessionId : "";
  const raw = Array.isArray(b.questions) ? b.questions : [];
  if (!raw.length) return { ok: false, error: "Add at least one question." };
  if (raw.length > MAX_QUESTIONS) return { ok: false, error: `At most ${MAX_QUESTIONS} questions.` };
  const questions: QuizQuestion[] = [];
  for (const [i, q] of raw.entries()) {
    const o = (q ?? {}) as Record<string, unknown>;
    const n = i + 1;
    const text = typeof o.text === "string" ? o.text.trim().slice(0, 200) : "";
    if (!text) return { ok: false, error: `Question ${n} needs text.` };
    const options = (Array.isArray(o.options) ? o.options : []).map(x => typeof x === "string" ? x.trim().slice(0, 80) : "");
    const filled = options.filter(Boolean);
    if (filled.length < 2) return { ok: false, error: `Question ${n} needs at least two answers.` };
    if (filled.length !== options.length) return { ok: false, error: `Question ${n} has an empty answer. Fill it in or remove it.` };
    if (options.length > 4) return { ok: false, error: `Question ${n}: at most four answers.` };
    const correct = Number(o.correct);
    if (!Number.isInteger(correct) || correct < 0 || correct >= options.length) return { ok: false, error: `Question ${n}: mark the correct answer.` };
    const seconds = SECONDS.includes(Number(o.seconds)) ? Number(o.seconds) : 20;
    questions.push({ text, options, correct, seconds });
  }
  return { ok: true, value: { title, sessionId, questions } };
}

const newId = () => "q" + randomBytes(5).toString("hex");

export async function saveQuiz(id: string | null, b: Record<string, unknown>, sessionIds: Set<string>): Promise<{ ok: true; quiz: Quiz } | { ok: false; error: string }> {
  const c = cleanQuiz(b, sessionIds);
  if (!c.ok) return c;
  const qid = id ?? newId();
  if (id && !(appwriteEnabled() ? await getRow<QuizRow>("quizzes", id) : mem.get(id))) return { ok: false, error: "No such quiz." };
  const row = { session_id: c.value.sessionId || null, data: JSON.stringify({ title: c.value.title, questions: c.value.questions }), updated_ms: Date.now() };
  if (appwriteEnabled()) await upsertRow("quizzes", qid, row); else mem.set(qid, { $id: qid, ...row });
  cache.delete(qid);
  return { ok: true, quiz: { id: qid, ...c.value } };
}

export async function deleteQuiz(id: string) {
  cache.delete(id);
  if (appwriteEnabled()) await deleteRow("quizzes", id); else mem.delete(id);
}
