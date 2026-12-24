/**
 * Event attendance rules, shared by the server and the screens. Pure: no storage here.
 *
 * Joining = being on the event's list in the app. Being "in the building" is separate: it starts with a
 * check-in (door QR, location or staff) and ends when they leave, are seen outside, or the day ends.
 */
export type MoveBy = "door" | "location" | "staff" | "self" | "auto";
export type Move = { t: number; d: "in" | "out"; by: MoveBy };
export type Attendee = {
  slug: string; memberId: string; name: string; call: string | null;
  /** On the organisers' delegate list. */ listed: boolean;
  joinedMs: number; via: "code" | "door" | "staff"; moves: Move[];
  /** Last time their phone or a check-in placed them in the building. */ seenMs: number;
};
/** One person's use of one session. Seconds, and the slides they looked at (by position). */
export type Usage = { live: number; online: number; replay: number; slides: number[]; liveAt?: number };
export type Activity = { slug: string; memberId: string; sessions: Record<string, Usage>; updatedMs: number };
export type Geo = { lat: number; lng: number; radius: number };

/** Events are in Nigeria (UTC+1 all year), so days run midnight to midnight there. */
export const lagosDay = (ms: number) => new Date(ms + 3_600_000).toISOString().slice(0, 10);

const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I/L
export const CODE_LEN = 6;
export const makeCode = (rand: (n: number) => number) => Array.from({ length: CODE_LEN }, () => CODE_CHARS[rand(CODE_CHARS.length)]).join("");
export const normaliseCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);

/**
 * Call number (Supreme Court enrolment number) in one form: "SCN 12345", "scn/012345" and "12345" are all "SCN012345".
 * Other professions' numbers are kept as typed, letters and digits only. Null if it can't be one.
 */
export function normaliseCall(s: string): string | null {
  const t = s.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const m = /^(?:SCN)?0*(\d{1,7})$/.exec(t);
  if (m) return Number(m[1]) ? `SCN${m[1]!.padStart(6, "0")}` : null;
  return /^(?=.*\d)[A-Z0-9]{4,20}$/.test(t) ? t : null;
}

const TITLES = new Set("mr mrs ms miss dr prof professor chief barr barrister san esq hon justice sir lady engr alhaji alhaja the and".split(" "));
const nameWords = (n: string) => n.toLowerCase().normalize("NFKD").replace(/[^a-z\s-]/g, "").split(/[\s-]+/).filter(w => w.length > 1 && !TITLES.has(w));
/** Do two versions of a name share a surname or first name? */
export const sameName = (a: string, b: string) => { const x = new Set(nameWords(a)); return nameWords(b).some(w => x.has(w)); };

export type Delegate = { call: string; name: string };
export const MAX_DELEGATES = 10_000;
/**
 * A pasted list or CSV with a name and a call number on each line, in any order. A header row
 * ("Surname, First name, SCN, Year of call") says which columns to use. Without one, the call number is the
 * cell that says SCN, else the longest 4-7 digit number, so serial, phone and email columns aren't mistaken for it.
 */
export function parseDelegates(text: string): { list: Delegate[]; skipped: number } {
  const lines = text.split(/\r?\n/).filter(l => l.trim()).map(splitCells);
  const head = lines[0] ?? [], callCol = head.findIndex(c => /scn|call|enrol/i.test(c) && !/year|date|\d/i.test(c));
  const nameCols = head.flatMap((c, i) => /name/i.test(c) && !/\d|firm|company|user/i.test(c) ? [i] : []);
  const byHead = callCol >= 0 && nameCols.length > 0;
  const out = new Map<string, Delegate>();
  let skipped = 0;
  for (const cells of byHead ? lines.slice(1) : lines) {
    let at = callCol, name = "";
    if (byHead) name = nameCols.map(i => cells[i] ?? "").filter(Boolean).join(" ");
    else {
      at = cells.findIndex(c => /^scn\b|^scn[\d/]/i.test(c));
      if (at < 0) cells.forEach((c, i) => { if (/^\d{4,7}$/.test(c) && (at < 0 || c.length > cells[at]!.length)) at = i; });
      name = cells.find((c, i) => i !== at && /[a-z]{2}/i.test(c) && !/[\d@]/.test(c)) ?? "";
    }
    const call = at >= 0 ? normaliseCall(cells[at] ?? "") : null;
    if (call && name) out.set(call, { call, name: name.slice(0, 120) }); else skipped++;
  }
  return { list: [...out.values()].slice(0, MAX_DELEGATES), skipped };
}
/** Cells of one line; "Obi, Ada" in quotes is one cell. */
const splitCells = (line: string) => [...line.matchAll(/(?:^|[,;\t])(?:\s*"((?:[^"]|"")*)"\s*|([^,;\t]*))/g)].map(m => (m[1]?.replace(/""/g, '"') ?? m[2] ?? "").trim());

/** Metres between two points. */
export function distance(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const r = Math.PI / 180, h = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lng - a.lng) * r / 2) ** 2;
  return 12_742_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}
/** Phones indoors are often 20-100 m out, so allow for that; "vague" means the reading can't settle it. */
export function place(geo: Geo, p: { lat: number; lng: number; accuracy: number }): "inside" | "outside" | "vague" {
  const d = distance(geo, p);
  if (d - p.accuracy > geo.radius) return "outside";
  return p.accuracy <= 500 && d - Math.min(p.accuracy, 100) <= geo.radius ? "inside" : "vague";
}

/** In the building now: their last move today was in. */
export function present(a: Pick<Attendee, "moves">, now: number) {
  const last = a.moves.at(-1);
  return Boolean(last && last.d === "in" && lagosDay(last.t) === lagosDay(now));
}
export const MAX_MOVES = 200;
export function move(a: Attendee, d: Move["d"], by: MoveBy, now: number): Attendee {
  if (d === "out") {
    if (present(a, now)) return { ...a, moves: [...a.moves, { t: now, d, by }].slice(-MAX_MOVES) };
    // Already out by location, and now they or staff say so too: location mustn't bring them back in.
    const was = a.moves.at(-1);
    return was?.d === "out" && was.by === "location" && by !== "location" ? { ...a, moves: [...a.moves.slice(0, -1), { ...was, by }] } : a;
  }
  if (present(a, now)) return { ...a, seenMs: now };
  const last = a.moves.at(-1), moves = [...a.moves];
  // Never checked out on an earlier day: close it when they were last seen.
  if (last?.d === "in" && a.seenMs > last.t && lagosDay(a.seenMs) === lagosDay(last.t)) moves.push({ t: a.seenMs, d: "out", by: "auto" });
  return { ...a, moves: [...moves, { t: now, d, by }].slice(-MAX_MOVES), seenMs: now };
}

export type DayRecord = { day: string; first: number; last: number; minutes: number; /** Didn't check out. */ open: boolean };
/** Arrival, departure and time in the building for each day. */
export function dayRecords(a: Pick<Attendee, "moves" | "seenMs">): DayRecord[] {
  const out = new Map<string, DayRecord & { from: number | null }>();
  for (const m of a.moves) {
    const day = lagosDay(m.t);
    let r = out.get(day);
    if (!r) { if (m.d === "out") continue; out.set(day, r = { day, first: m.t, last: m.t, minutes: 0, open: false, from: null }); }
    r.last = m.t;
    if (m.d === "in") r.from ??= m.t; else if (r.from !== null) { r.minutes += (m.t - r.from) / 60_000; r.from = null; }
  }
  return [...out.values()].map(({ from, ...r }) => {
    if (from === null) return { ...r, minutes: Math.round(r.minutes) };
    const last = lagosDay(a.seenMs) === r.day ? Math.max(a.seenMs, from) : from;
    return { ...r, last, minutes: Math.round(r.minutes + (last - from) / 60_000), open: true };
  });
}

/** Check-in is for the event's own days (any day if no dates are set). */
export const isEventDay = (ev: { days: { iso?: string }[] }, now: number) => { const d = ev.days.map(x => x.iso).filter(Boolean); return !d.length || d.includes(lagosDay(now)); };

export type UsageIn = { sessionId: string; live?: number; replay?: number; slides?: number[]; listening?: boolean };
/**
 * Adds a phone's report. Listening can't have lasted longer than the time since its last report, so a
 * replayed or made-up request can't add hours. `here` = checked in at the venue, so not counted as online.
 */
export function addUsage(a: Activity, items: UsageIn[], here: boolean, now: number): Activity {
  let room = Math.min(4 * 3600, a.updatedMs ? (now - a.updatedMs) / 1000 + 15 : 900);
  const take = (n: unknown) => { const v = typeof n === "number" && n > 0 ? Math.min(n, Math.max(0, room)) : 0; room -= v; return v; };
  const sessions = { ...a.sessions };
  for (const it of items) {
    const u = sessions[it.sessionId] ?? { live: 0, online: 0, replay: 0, slides: [] };
    const live = take(it.live), replay = take(it.replay);
    const slides = [...new Set([...u.slides, ...(Array.isArray(it.slides) ? it.slides : []).filter(n => Number.isInteger(n) && n >= 0 && n < 200)])].sort((x, y) => x - y);
    const { liveAt: _was, ...kept } = u;
    sessions[it.sessionId] = { ...kept, live: Math.round(u.live + live), online: Math.round(u.online + (here ? 0 : live)), replay: Math.round(u.replay + replay), slides, ...(it.listening ? { liveAt: now } : {}) };
  }
  return { ...a, sessions, updatedMs: now };
}

/** Phones report every 3 minutes while listening. */
export const LISTENING_MS = 5 * 60_000;
export type SessionStats = { id: string; title: string; day: number; now: number; live: number; online: number; liveMinutes: number; slides: number; replays: number; questions: number; voters: number };
export type PersonRow = { id: string; name: string; call: string | null; listed: boolean; joinedMs: number; present: boolean; days: DayRecord[]; liveMin: number; replayMin: number; slides: number };
export type Report = {
  now: number; people: PersonRow[]; sessions: SessionStats[];
  totals: { joined: number; present: number; checkedInToday: number; attended: number; listening: number; live: number; online: number; slides: number; replays: number };
};
type Talk = { id: string; title: string; day: number; questions: number; voters: number };
export function buildReport(attendees: Attendee[], activity: Activity[], talks: Talk[], now: number): Report {
  const today = lagosDay(now), usage = (u: Usage | undefined) => u ?? { live: 0, online: 0, replay: 0, slides: [] } as Usage;
  const listening = (u: Usage) => Boolean(u.liveAt && now - u.liveAt < LISTENING_MS);
  const some = (f: (u: Usage) => boolean) => activity.filter(a => Object.values(a.sessions).some(f)).length;
  const byId = new Map(activity.map(a => [a.memberId, a]));
  const people = attendees.map((a): PersonRow => {
    const us = Object.values(byId.get(a.memberId)?.sessions ?? {}), sum = (k: "live" | "replay") => Math.round(us.reduce((n, u) => n + u[k], 0) / 60);
    return { id: a.memberId, name: a.name, call: a.call, listed: a.listed, joinedMs: a.joinedMs, present: present(a, now), days: dayRecords(a), liveMin: sum("live"), replayMin: sum("replay"), slides: us.reduce((n, u) => n + u.slides.length, 0) };
  }).sort((a, b) => a.name.localeCompare(b.name));
  return {
    now, people,
    sessions: talks.map(t => {
      const us = activity.map(a => usage(a.sessions[t.id])), n = (f: (u: Usage) => boolean) => us.filter(f).length, live = n(u => u.live > 0);
      return { ...t, now: n(listening), live, online: n(u => u.online > 0), liveMinutes: live ? Math.max(1, Math.round(us.reduce((s, u) => s + u.live, 0) / live / 60)) : 0, slides: n(u => u.slides.length > 0), replays: n(u => u.replay > 0) };
    }),
    totals: {
      joined: people.length, present: people.filter(p => p.present).length, checkedInToday: people.filter(p => p.days.some(d => d.day === today)).length, attended: people.filter(p => p.days.length).length,
      listening: some(listening), live: some(u => u.live > 0), online: some(u => u.online > 0), slides: some(u => u.slides.length > 0), replays: some(u => u.replay > 0),
    },
  };
}

/** The attendance record as a spreadsheet: one row per person per day in the building. */
export function toCsv(people: PersonRow[]): string {
  const cell = (v: string | number) => { let s = String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }; // a leading = would run as a formula
  const time = (ms: number) => new Date(ms + 3_600_000).toISOString().slice(11, 16);
  const rows: (string | number)[][] = [["Name", "Call number", "On delegate list", "Date", "Arrived", "Left", "Minutes in building", "Minutes listened live", "Minutes of recordings", "Slides viewed"]];
  for (const p of people) {
    const who = [p.name, p.call ?? "", p.listed ? "Yes" : "No"], use = [p.liveMin, p.replayMin, p.slides];
    if (!p.days.length) rows.push([...who, "Not checked in", "", "", "", ...use]);
    p.days.forEach((d, i) => rows.push([...who, d.day, time(d.first), d.open ? "Not recorded" : time(d.last), d.minutes, ...(i ? ["", "", ""] : use)]));
  }
  return "\uFEFF" + rows.map(r => r.map(cell).join(",")).join("\r\n");
}
