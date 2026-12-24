import "server-only";
import { randomBytes } from "node:crypto";
import { appwriteEnabled, deleteRow, deleteRows, getRow, listRows, Q, rowId, upsertRow, type Row } from "@/lib/appwrite";

/**
 * Live polls (no right answer, unlike quizzes). Organisers write them per session,
 * open one at a time, and close it. Signed-in members vote once and may change
 * their vote while it's open.
 * Tables: polls (session_id, data JSON {question, options, state, showResults}, updated_ms),
 *         poll_votes (row id h(poll, voter); poll_id, session_id, voter, option, at_ms).
 */
export type PollState = "draft" | "open" | "closed";
export type Poll = { id: string; sessionId: string; question: string; options: string[]; state: PollState; showResults: boolean; updatedMs: number; openedMs?: number };
export type Tally = { counts: number[]; total: number };
export type PollView = Poll & Tally & { myVote: number | null };

export const MAX_OPTIONS = 6;
type PollRow = Row & { session_id: string; data: string; updated_ms: number };
type VoteRow = Row & { poll_id: string; session_id: string; voter: string; option: number; at_ms: number };

const mem = { polls: new Map<string, PollRow>(), votes: new Map<string, VoteRow>() };

const parse = (r: PollRow): Poll => {
  const d = (() => { try { return JSON.parse(r.data) as Partial<Poll>; } catch { return {}; } })();
  return {
    id: r.$id, sessionId: r.session_id, question: d.question ?? "", options: d.options ?? [],
    state: d.state ?? "draft", showResults: d.showResults !== false, updatedMs: Number(r.updated_ms) || 0,
    ...(d.openedMs ? { openedMs: d.openedMs } : {}),
  };
};

export const validPollId = (id: string) => /^p[0-9a-f]{10}$/.test(id);

export function cleanPoll(b: Record<string, unknown>): { ok: true; question: string; options: string[] } | { ok: false; error: string } {
  const question = typeof b.question === "string" ? b.question.trim().slice(0, 200) : "";
  if (!question) return { ok: false, error: "Write the question." };
  const options = (Array.isArray(b.options) ? b.options : []).map(o => typeof o === "string" ? o.trim().slice(0, 80) : "");
  if (options.some(o => !o)) return { ok: false, error: "Fill in every option, or remove the empty one." };
  if (options.length < 2) return { ok: false, error: "Add at least two options." };
  if (options.length > MAX_OPTIONS) return { ok: false, error: `At most ${MAX_OPTIONS} options.` };
  if (new Set(options.map(o => o.toLowerCase())).size !== options.length) return { ok: false, error: "Two options are the same." };
  return { ok: true, question, options };
}

// ---------- Reads (cached briefly: every phone in the room polls) ----------

const listCache = new Map<string, { at: number; polls: Poll[] }>();
const tallyCache = new Map<string, { at: number; votes: VoteRow[] }>();

export async function pollsFor(sessionId: string, fresh = false): Promise<Poll[]> {
  const c = listCache.get(sessionId);
  if (!fresh && c && Date.now() - c.at < 1500) return c.polls;
  const rows = appwriteEnabled()
    ? await listRows<PollRow>("polls", [Q.equal("session_id", sessionId)])
    : [...mem.polls.values()].filter(r => r.session_id === sessionId);
  const polls = rows.map(parse).sort((a, b) => a.updatedMs - b.updatedMs || a.id.localeCompare(b.id));
  listCache.set(sessionId, { at: Date.now(), polls });
  return polls;
}

async function votesFor(pollId: string, fresh = false): Promise<VoteRow[]> {
  const c = tallyCache.get(pollId);
  if (!fresh && c && Date.now() - c.at < 1500) return c.votes;
  const votes = appwriteEnabled()
    ? await listRows<VoteRow>("poll_votes", [Q.equal("poll_id", pollId)])
    : [...mem.votes.values()].filter(v => v.poll_id === pollId);
  tallyCache.set(pollId, { at: Date.now(), votes });
  return votes;
}

export function tally(options: number, votes: { option: number }[]): Tally {
  const counts = Array.from({ length: options }, () => 0);
  for (const v of votes) if (v.option >= 0 && v.option < options) counts[v.option]++;
  return { counts, total: counts.reduce((a, b) => a + b, 0) };
}

/** How many different people voted in a session's polls. */
export async function votersIn(sessionId: string): Promise<number> {
  const polls = (await pollsFor(sessionId)).filter(p => p.state !== "draft");
  return new Set((await Promise.all(polls.map(p => votesFor(p.id)))).flat().map(v => v.voter)).size;
}

export async function withTally(p: Poll, voter: string | null, fresh = false): Promise<PollView> {
  const votes = await votesFor(p.id, fresh);
  const mine = voter ? votes.find(v => v.voter === voter) : undefined;
  return { ...p, ...tally(p.options.length, votes), myVote: mine ? mine.option : null };
}

async function getPoll(id: string): Promise<Poll | null> {
  if (!validPollId(id)) return null;
  const r = appwriteEnabled() ? await getRow<PollRow>("polls", id) : mem.polls.get(id) ?? null;
  return r ? parse(r) : null;
}

// ---------- Writes ----------

async function write(p: Poll) {
  const row = { session_id: p.sessionId, data: JSON.stringify({ question: p.question, options: p.options, state: p.state, showResults: p.showResults, ...(p.openedMs ? { openedMs: p.openedMs } : {}) }), updated_ms: p.updatedMs };
  if (appwriteEnabled()) await upsertRow("polls", p.id, row); else mem.polls.set(p.id, { $id: p.id, ...row });
  listCache.delete(p.sessionId);
}

export async function createPoll(sessionId: string, b: Record<string, unknown>): Promise<{ ok: true; poll: Poll } | { ok: false; error: string }> {
  const c = cleanPoll(b);
  if (!c.ok) return c;
  if ((await pollsFor(sessionId, true)).length >= 50) return { ok: false, error: "This session already has 50 polls." };
  const poll: Poll = { id: "p" + randomBytes(5).toString("hex"), sessionId, question: c.question, options: c.options, state: "draft", showResults: b.showResults !== false, updatedMs: Date.now() };
  await write(poll);
  return { ok: true, poll };
}

export type PollPatch = { question?: unknown; options?: unknown; state?: unknown; showResults?: unknown };

/**
 * Edit text (drafts only, so votes always match the options), open/close, or
 * show/hide results to voters. Opening a poll closes any other open poll in the session.
 */
export async function updatePoll(id: string, b: PollPatch): Promise<{ ok: true; poll: Poll } | { ok: false; error: string; status?: number }> {
  const p = await getPoll(id);
  if (!p) return { ok: false, error: "Unknown poll.", status: 404 };
  const next = { ...p, updatedMs: Date.now() };
  if (b.question !== undefined || b.options !== undefined) {
    if (p.state !== "draft") return { ok: false, error: "A poll can only be edited before it opens." };
    const c = cleanPoll({ question: b.question ?? p.question, options: b.options ?? p.options });
    if (!c.ok) return c;
    next.question = c.question; next.options = c.options;
  }
  if (typeof b.showResults === "boolean") next.showResults = b.showResults;
  if (b.state === "open" || b.state === "closed" || b.state === "draft") {
    if (b.state === "draft" && (await votesFor(id, true)).length) return { ok: false, error: "This poll has votes. Close it instead." };
    if (b.state === "open" && p.state !== "open") {
      for (const o of await pollsFor(p.sessionId, true)) if (o.id !== id && o.state === "open") await write({ ...o, state: "closed", updatedMs: Date.now() });
      next.openedMs = Date.now();
    }
    next.state = b.state;
  }
  await write(next);
  return { ok: true, poll: next };
}

export async function deletePoll(id: string): Promise<boolean> {
  const p = await getPoll(id);
  if (!p) return false;
  if (appwriteEnabled()) {
    await deleteRows("poll_votes", [Q.equal("poll_id", id)]).catch(e => console.error("poll votes", e));
    await deleteRow("polls", id);
  } else {
    mem.polls.delete(id);
    for (const [k, v] of mem.votes) if (v.poll_id === id) mem.votes.delete(k);
  }
  listCache.delete(p.sessionId); tallyCache.delete(id);
  return true;
}

/** One vote per member per poll; voting again changes it. Only while the poll is open. */
export async function vote(sessionId: string, pollId: string, voter: string, option: number): Promise<{ ok: true; view: PollView } | { ok: false; error: string; status: number }> {
  const p = await getPoll(pollId);
  if (!p || p.sessionId !== sessionId) return { ok: false, error: "Unknown poll.", status: 404 };
  if (p.state !== "open") return { ok: false, error: "This poll is closed.", status: 409 };
  if (!Number.isInteger(option) || option < 0 || option >= p.options.length) return { ok: false, error: "Pick one of the options.", status: 400 };
  const id = rowId("poll", pollId, voter);
  const row = { poll_id: pollId, session_id: sessionId, voter, option, at_ms: Date.now() };
  if (appwriteEnabled()) await upsertRow("poll_votes", id, row); else mem.votes.set(id, { $id: id, ...row });
  tallyCache.delete(pollId);
  return { ok: true, view: await withTally(p, voter, true) };
}

/** What phones and the venue screen show: the open poll, else the most recently closed one. */
export async function currentPoll(sessionId: string): Promise<Poll | null> {
  const polls = await pollsFor(sessionId);
  return polls.find(p => p.state === "open")
    ?? polls.filter(p => p.state === "closed").sort((a, b) => b.updatedMs - a.updatedMs || (b.openedMs ?? 0) - (a.openedMs ?? 0))[0]
    ?? null;
}

/** Members only see results once they've voted (or the poll closed), and only if allowed. */
export function forVoter(v: PollView): PollView {
  const see = v.showResults && (v.myVote !== null || v.state === "closed");
  return see ? v : { ...v, counts: v.counts.map(() => 0), total: 0 };
}
