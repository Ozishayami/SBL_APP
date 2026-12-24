import "server-only";
import { randomInt } from "node:crypto";
import { appwriteEnabled, deleteRow, deleteRows, getRow, listRows, Q, rowId, upsertRow, type Row } from "@/lib/appwrite";
import { shortSign } from "@/lib/auth/session";
import { addUsage, buildReport, makeCode, move, normaliseCode, parseDelegates, present, type Activity, type Attendee, type Delegate, type Geo, type Report, type UsageIn } from "@/lib/attendance";
import { sessionsFor } from "@/lib/data";
import { readBoard } from "@/lib/interact/store";
import { votersIn } from "@/lib/poll-store";

/**
 * Storage for event attendance.
 * - `attendees`: one row per person per event (who joined, and when they came and went).
 * - `activity`: one row per person per event (listening and slides, per session).
 * - app_settings "attendance": each event's join code and rules. Kept apart from the event itself,
 *   which every member's phone receives. app_settings hash("roster", event): the delegate list.
 */
export type JoinSettings = { code: string; open: boolean; listOnly: boolean; geo: Geo | null; delegates: number };
type All = Record<string, JoinSettings>;
type SettingRow = Row & { value: string };
type ARow = Row & { event_slug: string; member_id: string; name: string; call_number: string | null; listed: boolean; joined_ms: number; via: Attendee["via"]; moves: string; seen_ms: number };
type URow = Row & { event_slug: string; member_id: string; data: string; updated_ms: number };

const mem = { settings: new Map<string, unknown>(), attendees: new Map<string, ARow>(), activity: new Map<string, URow>() };
const readSetting = async <T>(id: string): Promise<T | null> => {
  if (!appwriteEnabled()) return (mem.settings.get(id) as T | undefined) ?? null;
  const r = await getRow<SettingRow>("app_settings", id);
  return r ? JSON.parse(r.value) as T : null;
};
const writeSetting = async (id: string, v: unknown) => {
  if (appwriteEnabled()) await upsertRow("app_settings", id, { value: JSON.stringify(v), updated_ms: Date.now() }); else mem.settings.set(id, v);
};

let cache: { at: number; v: All } | null = null;
async function settings(fresh = false): Promise<All> {
  if (!fresh && cache && Date.now() - cache.at < 10_000) return cache.v;
  const v = await readSetting<All>("attendance") ?? {};
  cache = { at: Date.now(), v };
  return v;
}
export const joinSettings = async (slug: string, fresh = false): Promise<JoinSettings | null> => (await settings(fresh))[slug] ?? null;
export async function eventForCode(code: string): Promise<string | null> {
  const c = normaliseCode(code), find = (all: All) => Object.keys(all).find(s => all[s]!.code === c) ?? null;
  return c ? find(await settings()) ?? find(await settings(true)) : null; // a code made seconds ago on another server
}

export type JoinPatch = { open?: unknown; listOnly?: unknown; newCode?: unknown; geo?: unknown; delegates?: unknown };
/** Change an event's joining rules; the first call sets joining up. */
export async function saveJoinSettings(slug: string, b: JoinPatch): Promise<{ ok: true; settings: JoinSettings; skipped?: number } | { ok: false; error: string }> {
  const all = await settings(true), taken = new Set(Object.values(all).map(s => s.code));
  const code = () => { let c; do c = makeCode(randomInt); while (taken.has(c)); return c; };
  const s: JoinSettings = { ...(all[slug] ?? { code: code(), open: true, listOnly: false, geo: null, delegates: 0 }) };
  let skipped: number | undefined;
  if (typeof b.open === "boolean") s.open = b.open;
  if (b.newCode === true) s.code = code();
  if (b.geo === null) s.geo = null;
  else if (b.geo !== undefined) {
    const g = b.geo as Partial<Geo>;
    if (typeof g?.lat !== "number" || typeof g.lng !== "number" || !(Math.abs(g.lat) <= 90) || !(Math.abs(g.lng) <= 180)) return { ok: false, error: "That location doesn't look right. Use latitude, longitude, e.g. 6.4281, 3.4219." };
    s.geo = { lat: g.lat, lng: g.lng, radius: Math.min(2000, Math.max(50, Math.round(Number(g.radius) || 200))) };
  }
  if (typeof b.delegates === "string") {
    const r = parseDelegates(b.delegates);
    if (b.delegates.trim() && !r.list.length) return { ok: false, error: "No names with call numbers found. Put one person per line: name, call number." };
    await writeSetting(rowId("roster", slug), r.list);
    s.delegates = r.list.length; skipped = r.skipped;
    if (!s.delegates) s.listOnly = false;
  }
  if (typeof b.listOnly === "boolean") {
    if (b.listOnly && !s.delegates) return { ok: false, error: "Add the delegate list first." };
    s.listOnly = b.listOnly;
  }
  const next = { ...all, [slug]: s };
  await writeSetting("attendance", next);
  cache = { at: Date.now(), v: next };
  return { ok: true, settings: s, skipped };
}
export const delegate = async (slug: string, call: string) => (await readSetting<Delegate[]>(rowId("roster", slug)) ?? []).find(d => d.call === call) ?? null;

// ---------- Door QR: changes every 30 seconds, so a photo of it soon stops working ----------
const STEP = 30_000, DOOR_MS = 10 * 60_000; // long enough to fill in the join form
const doorSig = (slug: string, code: string, n: number) => shortSign(`door|${slug}|${code}|${n}`);
export async function doorToken(slug: string, code: string, now = Date.now()) { const n = Math.floor(now / STEP); return `${n.toString(36)}.${await doorSig(slug, code, n)}`; }
export async function validDoor(slug: string, code: string, token: unknown, now = Date.now()): Promise<boolean> {
  const m = typeof token === "string" ? /^([0-9a-z]{4,9})\.([\w-]{16})$/.exec(token) : null;
  if (!m) return false;
  const n = parseInt(m[1]!, 36), age = now - n * STEP;
  return age >= -STEP && age <= DOOR_MS && m[2] === await doorSig(slug, code, n);
}

// ---------- People ----------
const idOf = (kind: "att" | "act", slug: string, member: string) => rowId(kind, slug, member);
const toAttendee = (r: ARow): Attendee => ({ slug: r.event_slug, memberId: r.member_id, name: r.name, call: r.call_number ?? null, listed: r.listed, joinedMs: Number(r.joined_ms), via: r.via, moves: JSON.parse(r.moves) as Attendee["moves"], seenMs: Number(r.seen_ms) });
export async function getAttendee(slug: string, member: string): Promise<Attendee | null> {
  const id = idOf("att", slug, member), r = appwriteEnabled() ? await getRow<ARow>("attendees", id) : mem.attendees.get(id) ?? null;
  return r ? toAttendee(r) : null;
}
export async function saveAttendee(a: Attendee): Promise<Attendee> {
  const id = idOf("att", a.slug, a.memberId);
  const data = { event_slug: a.slug, member_id: a.memberId, name: a.name.slice(0, 120), call_number: a.call, listed: a.listed, joined_ms: a.joinedMs, via: a.via, moves: JSON.stringify(a.moves), seen_ms: a.seenMs };
  if (appwriteEnabled()) await upsertRow("attendees", id, data); else mem.attendees.set(id, { $id: id, ...data });
  return a;
}
export async function listAttendees(slug: string): Promise<Attendee[]> {
  return (appwriteEnabled() ? await listRows<ARow>("attendees", [Q.equal("event_slug", slug)]) : [...mem.attendees.values()].filter(r => r.event_slug === slug)).map(toAttendee);
}
/** Is this call number already used at the event by someone else? */
export async function callTaken(slug: string, call: string, member: string | null): Promise<boolean> {
  const rows = appwriteEnabled() ? await listRows<ARow>("attendees", [Q.equal("event_slug", slug), Q.equal("call_number", call)]) : [...mem.attendees.values()].filter(r => r.event_slug === slug && r.call_number === call);
  return rows.some(r => r.member_id !== member);
}
/** Record a check-in or check-out. Null if they haven't joined. */
export async function recordMove(slug: string, member: string, d: "in" | "out", by: "door" | "location" | "staff" | "self", now = Date.now()): Promise<Attendee | null> {
  const a = await getAttendee(slug, member);
  if (!a) return null;
  const next = move(a, d, by, now);
  return next === a ? a : saveAttendee(next);
}

// ---------- Listening and slides ----------
const toActivity = (r: URow): Activity => ({ slug: r.event_slug, memberId: r.member_id, sessions: JSON.parse(r.data) as Activity["sessions"], updatedMs: Number(r.updated_ms) });
export async function recordUsage(slug: string, member: string, items: UsageIn[], now = Date.now()) {
  const id = idOf("act", slug, member);
  const [row, who] = await Promise.all([appwriteEnabled() ? getRow<URow>("activity", id) : mem.activity.get(id) ?? null, items.some(i => i.live) ? getAttendee(slug, member) : null]);
  const next = addUsage(row ? toActivity(row) : { slug, memberId: member, sessions: {}, updatedMs: 0 }, items, Boolean(who && present(who, now)), now);
  const data = { event_slug: slug, member_id: member, data: JSON.stringify(next.sessions), updated_ms: now };
  if (appwriteEnabled()) await upsertRow("activity", id, data); else mem.activity.set(id, { $id: id, ...data });
}

const reports = new Map<string, { at: number; v: Promise<Report> }>();
/** Everything the organisers' Attendance tab shows. Briefly cached: it reads a row per person. */
export function report(slug: string, fresh = false): Promise<Report> {
  const hit = reports.get(slug);
  if (!fresh && hit && Date.now() - hit.at < 5_000) return hit.v;
  const v = (async () => {
    const talks = sessionsFor(slug).filter(s => s.track !== "Break");
    const [people, activity, qa] = await Promise.all([
      listAttendees(slug),
      appwriteEnabled() ? listRows<URow>("activity", [Q.equal("event_slug", slug)]) : [...mem.activity.values()].filter(r => r.event_slug === slug),
      Promise.all(talks.map(async s => ({ id: s.id, title: s.title, day: s.day, questions: (await readBoard(s.id)).questions.filter(q => q.status !== "hidden").length, voters: await votersIn(s.id) }))),
    ]);
    return buildReport(people, activity.map(toActivity), qa, Date.now());
  })();
  reports.set(slug, { at: Date.now(), v });
  v.catch(() => reports.delete(slug));
  return v;
}

/** An account was deleted: so is its attendance at every event. */
export async function forgetAttendee(member: string) {
  if (appwriteEnabled()) await Promise.all(["attendees", "activity"].map(t => deleteRows(t, [Q.equal("member_id", member)])));
  else for (const m of [mem.attendees, mem.activity]) for (const [k, r] of m) if (r.member_id === member) m.delete(k);
  reports.clear();
}

/** The event is gone: so are its attendance records. */
export async function deleteAttendance(slug: string) {
  const all = await settings(true);
  if (all[slug]) { const { [slug]: _gone, ...rest } = all; await writeSetting("attendance", rest); cache = null; }
  reports.delete(slug);
  if (appwriteEnabled()) await Promise.all([deleteRows("attendees", [Q.equal("event_slug", slug)]), deleteRows("activity", [Q.equal("event_slug", slug)]), deleteRow("app_settings", rowId("roster", slug))]);
  else { mem.settings.delete(rowId("roster", slug)); for (const m of [mem.attendees, mem.activity]) for (const [k, r] of m) if (r.event_slug === slug) m.delete(k); }
}
