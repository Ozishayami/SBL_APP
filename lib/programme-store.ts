import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { appwriteEnabled, deleteFile, deleteRow, getRow, listRows, upsertRow, uploadFile, viewFile, type Row } from "@/lib/appwrite";
import { listMembers, type Member } from "@/lib/auth/members";
import { BUILT_IN_BODIES, DEFAULT_BODY, getBody, setBodies, type Body, type Director } from "@/lib/bodies";
import { PRACTICE_AREAS } from "@/lib/practice-areas";
import { dayTabLabel, rangeLabel } from "@/lib/dates";
import { listQuizRows, summaries, type QuizRow } from "@/lib/quiz-store";
import { SAMPLE_PROGRAMME, setProgramme, type DeliveryMethod, type EventKind, type ExternalPlatform, type Programme, type SblEvent, type Session, type SessionStatus, type Slide, type Speaker, type Sponsor, type Guest, type Resource, type Announcement } from "@/lib/data";

/**
 * The organisers' programme, stored in Appwrite:
 *   events       (row id = event slug)  data: JSON of the event
 *   sessions     (row id = session id)  event_slug, data: JSON of the session (no slides)
 *   slide_decks  (row id = session id)  pages: JSON [{f, w, h}], live, name
 *   members.profile                     speaker title / organisation / bio
 *   app_settings row "bodies"           the NBA bodies: JSON Body[] (built-in list until first edited)
 *   events.data.guests                  event-only speakers (not members); headshots in "slides"
 * Slide page images live in the private storage bucket "slides".
 * Until the first event exists the sample programme is shown.
 */

type EventRow = Row & { data: string; sort?: number };
type SessionRow = Row & { event_slug: string; data: string; sort?: number };
type DeckRow = Row & { name?: string | null; pages: string; live?: boolean; uploaded_by?: string | null; updated_ms?: number };
export type DeckPage = { f: string; w: number; h: number };
export type Deck = { sessionId: string; name: string; pages: DeckPage[]; live: boolean; uploadedBy: string | null; updatedMs: number };

export const BUCKET = "slides";
export const TRACKS: Session["track"][] = ["Plenary", "Panel", "Workshop", "Break", "Webinar"];
export const MAX_PAGES = 200;

// ---------- table access with an in-memory fallback (local dev / tests) ----------
const mem: Record<string, Map<string, Row>> = { events: new Map(), sessions: new Map(), slide_decks: new Map(), app_settings: new Map() };
const memFiles = new Map<string, { bytes: Uint8Array; type: string }>();

const list = async <T extends Row>(table: string) => appwriteEnabled() ? listRows<T>(table, []) : [...mem[table].values()] as T[];
const get = async <T extends Row>(table: string, id: string) => appwriteEnabled() ? getRow<T>(table, id) : (mem[table].get(id) as T | undefined) ?? null;
async function put(table: string, id: string, data: Record<string, unknown>) {
  if (appwriteEnabled()) await upsertRow(table, id, data);
  else mem[table].set(id, { $id: id, ...(mem[table].get(id) ?? {}), ...data });
}
async function del(table: string, id: string) {
  if (appwriteEnabled()) await deleteRow(table, id); else mem[table].delete(id);
}

// ---------- loading ----------
let cache: { at: number; p: Programme } | null = null;
let lastGood: Programme | null = null;
const TTL = 10_000;

export function invalidateProgramme() { cache = null; }

const hueFor = (id: string) => parseInt(createHash("sha1").update(id).digest("hex").slice(0, 4), 16) % 360;
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]!.toUpperCase()).join("") || "?";
const parse = <T,>(s: string, fallback: T): T => { try { return JSON.parse(s) as T; } catch { return fallback; } };

export const deckSlides = (d: Pick<Deck, "pages">): Slide[] =>
  d.pages.map((pg, i) => ({ id: pg.f, title: `Slide ${i + 1}`, body: "", highlights: [], image: `/api/slides/${pg.f}`, w: pg.w, h: pg.h }));

const toDeck = (r: DeckRow): Deck => ({ sessionId: r.$id, name: r.name ?? "", pages: parse<DeckPage[]>(r.pages, []), live: Boolean(r.live), uploadedBy: r.uploaded_by ?? null, updatedMs: r.updated_ms ?? 0 });

export const speakerFromMember = (m: Member): Speaker => ({
  id: m.id, name: m.name, initials: initials(m.name), hue: hueFor(m.id),
  role: m.profile.title ?? "Speaker", organization: m.profile.organization ?? "", bio: m.profile.bio ?? "",
  ...(m.profile.linkedin ? { linkedin: m.profile.linkedin } : {}), ...(m.profile.photo ? { photo: `/api/slides/${m.profile.photo}` } : {}),
});

export const speakerFromGuest = (g: Guest): Speaker => ({
  id: g.id, name: g.name, initials: initials(g.name), hue: hueFor(g.id),
  role: g.title || "Speaker", organization: g.organization, bio: g.bio, guest: true,
  ...(g.linkedin ? { linkedin: g.linkedin } : {}), ...(g.photo ? { photo: `/api/slides/${g.photo}` } : {}),
});

/** Build the programme from rows (pure; exported for tests). */
export function buildProgramme(evRows: EventRow[], sesRows: SessionRow[], deckRows: DeckRow[], members: Member[], quizRows: QuizRow[] = [], bodies: Body[] = BUILT_IN_BODIES): Programme {
  const liveDecks = new Map(deckRows.map(toDeck).filter(d => d.live && d.pages.length).map(d => [d.sessionId, d]));
  const withDecks = (list: Session[]) => list.map(s => liveDecks.has(s.id) ? { ...s, slides: deckSlides(liveDecks.get(s.id)!) } : s);

  let p: Omit<Programme, "v" | "bodies">;
  if (!evRows.length) {
    p = { ...SAMPLE_PROGRAMME, sessions: withDecks(SAMPLE_PROGRAMME.sessions), quizzes: [...SAMPLE_PROGRAMME.quizzes, ...summaries(quizRows)] };
  } else {
    const events = evRows
      .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || a.$id.localeCompare(b.$id))
      .map(r => ({ ...parse<Omit<SblEvent, "slug">>(r.data, {} as Omit<SblEvent, "slug">), slug: r.$id }));
    const slugs = new Set(events.map(e => e.slug));
    const byId = new Map(members.filter(m => m.active).map(m => [m.id, m]));
    const lastDay = new Map(events.map(e => [e.slug, Math.max(1, e.days?.length ?? 1)]));
    const guestIds = new Map(events.map(e => [e.slug, new Set((e.guests ?? []).map(g => g.id))]));
    const sessions = sesRows
      .filter(r => slugs.has(r.event_slug))
      .map(r => {
        const d = parse<Partial<Session>>(r.data, {});
        const own = guestIds.get(r.event_slug);
        const speakerIds = (d.speakerIds ?? []).filter(id => byId.has(id) || own?.has(id));
        // A day removed from the event: its sessions move to the last day left, instead of vanishing from every list.
        const day = Math.min(d.day ?? 1, lastDay.get(r.event_slug)!);
        return { ...d, day, id: r.$id, eventSlug: r.event_slug, speakerIds, slides: [] } as Session;
      })
      .sort((a, b) => a.day - b.day || a.start.localeCompare(b.start) || a.title.localeCompare(b.title));
    const used = new Set(sessions.flatMap(s => s.speakerIds));
    // Members who speak somewhere, plus every event's own guests (staff need unassigned ones too).
    const speakers = [...[...used].filter(id => byId.has(id)).map(id => speakerFromMember(byId.get(id)!)), ...events.flatMap(e => (e.guests ?? []).map(speakerFromGuest))];
    p = { events, sessions: withDecks(sessions), speakers, quizzes: summaries(quizRows), sample: false };
  }
  const v = createHash("sha1").update(JSON.stringify([p, bodies])).digest("hex").slice(0, 12);
  return { ...p, bodies, v };
}

/** Load (10 s cache per server instance) and install the programme. */
export async function loadProgramme(fresh = false): Promise<Programme> {
  if (!fresh && cache && Date.now() - cache.at < TTL) { setProgramme(cache.p); return cache.p; }
  let p: Programme;
  try {
    const [ev, ses, decks, members, quizRows, bodies] = await Promise.all([
      list<EventRow>("events"), list<SessionRow>("sessions"), list<DeckRow>("slide_decks"), listMembers(), listQuizRows(), loadBodies(),
    ]);
    p = buildProgramme(ev, ses, decks, members, quizRows, bodies);
  } catch (e) {
    // Database hiccup: keep showing the last programme we had rather than failing (or the sample).
    if (!lastGood) throw e;
    console.error("programme: using the last good copy", e);
    setProgramme(lastGood);
    return lastGood;
  }
  lastGood = p;
  cache = { at: Date.now(), p };
  setProgramme(p);
  return p;
}

/** Members don't see draft events (or their sessions and quizzes); organisers see everything. */
export function forViewer(p: Programme, organiser: boolean): Programme {
  if (organiser || p.sample) return p;
  const events = p.events.filter(e => e.published !== false);
  const slugs = new Set(events.map(e => e.slug));
  const sessions = p.sessions.filter(s => slugs.has(s.eventSlug));
  const ids = new Set(sessions.map(s => s.id));
  const used = new Set(sessions.flatMap(s => s.speakerIds));
  return { ...p, events, sessions, quizzes: p.quizzes.filter(q => ids.has(q.sessionId)), speakers: p.speakers.filter(sp => used.has(sp.id)) };
}

/** What a signed-out visitor (open Q&A link) may see: titles and times only. */
export const publicProgramme = (p: Programme): Programme => ({
  ...p,
  speakers: [],
  quizzes: [],
  bodies: p.bodies.map(({ image: _i, directors: _d, ...b }) => b),
  events: p.events.map(({ announcements: _a, resources: _r, contactEmail: _e, contactPhone: _p, banner: _b, guests: _g, ...e }) => e), // images need sign-in
  sessions: p.sessions.map(s => ({ ...s, speakerIds: [], speakerRoles: {}, slides: [], meetingUrl: undefined, recordingId: undefined })),
});

// ---------- validation ----------
const str = (v: unknown, max: number) => typeof v === "string" ? v.trim().slice(0, max) : "";
const oneOf = <T extends string>(v: unknown, opts: readonly T[], d: T): T => opts.includes(v as T) ? v as T : d;
const STATUSES: SessionStatus[] = ["upcoming", "live", "ended"];
const time = (v: unknown, d: string) => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : d;

export const slugify = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s_]+/g, "-").replace(/-+/g, "-").slice(0, 28).replace(/^[-_]+|-$/g, ""); // ids must start with a letter or digit
const suffix = () => randomBytes(2).toString("hex");

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

const isoDate = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + "T00:00:00Z")) ? v : undefined;
const httpsUrl = (v: unknown, max = 500) => { const t = str(v, max); if (!t) return undefined; const u = /^https?:\/\//i.test(t) ? t : "https://" + t; return /^https?:\/\/[^\s/$.?#][^\s]*$/i.test(u) ? u.replace(/^http:/i, "https:") : null; };
const EMAIL = /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/;

export function cleanEvent(b: Record<string, unknown>): Result<Omit<SblEvent, "slug">> {
  const title = str(b.title, 160);
  if (!title) return { ok: false, error: "Enter the event title." };
  const body = str(b.body, 20) || DEFAULT_BODY;
  if (!getBody(body)) return { ok: false, error: "Choose the NBA body that runs this event." };
  const branch = body === "branches" ? str(b.branch, 40).replace(/\s+branch$/i, "") : "";
  if (body === "branches" && !branch) return { ok: false, error: "Enter the branch, e.g. Lagos." };
  const shortTitle = str(b.shortTitle, 40) || title.slice(0, 40);
  const rawDays = Array.isArray(b.days) ? b.days.slice(0, 14) : [];
  const days = rawDays.map((d, i) => {
    const o = (d ?? {}) as Record<string, unknown>;
    const iso = isoDate(o.iso);
    return { day: i + 1, label: str(o.label, 20) || `Day ${i + 1}`, date: str(o.date, 20) || (iso ? dayTabLabel(iso) : ""), ...(iso ? { iso } : {}) };
  });
  const isos = days.map(d => d.iso).filter((x): x is string => Boolean(x));
  const link = (v: unknown, what: string): Result<string | undefined> => { const u = httpsUrl(v); return u === null ? { ok: false, error: `${what}: enter a web address (https://…).` } : { ok: true, value: u }; };
  const reg = link(b.registrationUrl, "Registration link"); if (!reg.ok) return reg;
  const map = link(b.mapUrl, "Map link"); if (!map.ok) return map;
  const email = str(b.contactEmail, 160);
  if (email && !EMAIL.test(email)) return { ok: false, error: "Contact email doesn't look right." };
  const phone = str(b.contactPhone, 24);
  if (phone && !/^\+?[0-9 ()-]{7,24}$/.test(phone)) return { ok: false, error: "Contact phone: digits, spaces and an optional +." };
  const cpd = Number(b.cpdPoints);
  const rooms = [...new Set((Array.isArray(b.rooms) ? b.rooms : []).map(r => str(r, 60)).filter(Boolean))].slice(0, 30);
  const sponsors: Sponsor[] = [];
  for (const x of (Array.isArray(b.sponsors) ? b.sponsors : []).slice(0, 40)) {
    const o = (x ?? {}) as Record<string, unknown>; const name = str(o.name, 80); if (!name) continue;
    const url = httpsUrl(o.url); if (url === null) return { ok: false, error: `Sponsor “${name}”: the website must be a web address.` };
    sponsors.push({ name, tier: str(o.tier, 30) || "Partner", ...(url ? { url } : {}) });
  }
  const resources: Resource[] = [];
  for (const x of (Array.isArray(b.resources) ? b.resources : []).slice(0, 40)) {
    const o = (x ?? {}) as Record<string, unknown>; const t = str(o.title, 120); if (!t) continue;
    const url = httpsUrl(o.url); if (!url) return { ok: false, error: `Document “${t}”: add a link (https://…).` };
    resources.push({ title: t, url, ...(str(o.kind, 20) ? { kind: str(o.kind, 20) } : {}) });
  }
  const announcements: Announcement[] = (Array.isArray(b.announcements) ? b.announcements : []).slice(0, 100).flatMap(x => {
    const o = (x ?? {}) as Record<string, unknown>; const t = str(o.title, 140);
    if (!t || typeof o.id !== "string" || !/^an[0-9a-f]{8}$/.test(o.id) || typeof o.at !== "number") return [];
    const url = httpsUrl(o.url);
    return [{ id: o.id, title: t, at: o.at, ...(str(o.body, 1000) ? { body: str(o.body, 1000) } : {}), ...(url ? { url } : {}), ...(o.pinned === true ? { pinned: true } : {}) }];
  });
  const guests: Guest[] = [];
  for (const x of (Array.isArray(b.guests) ? b.guests : []).slice(0, MAX_GUESTS)) {
    const g = cleanGuest(x, typeof (x as Record<string, unknown>)?.id === "string" ? String((x as Record<string, unknown>).id) : "");
    if (g.ok) guests.push(g.value);
  }
  const opt = <T,>(k: string, v: T | undefined | "" | 0) => v ? { [k]: v } : {};
  return {
    ok: true,
    value: {
      title, shortTitle, body, ...opt("branch", branch),
      kind: oneOf<EventKind>(b.kind, ["conference", "webinar"], "conference"),
      monogram: (str(b.monogram, 3) || initials(shortTitle)).toUpperCase(),
      hue: Number.isFinite(Number(b.hue)) ? ((Math.round(Number(b.hue)) % 360) + 360) % 360 : 226,
      dateLabel: str(b.dateLabel, 40) || rangeLabel(isos),
      days: days.length ? days : [{ day: 1, label: "Day 1", date: "" }],
      venue: str(b.venue, 160),
      description: str(b.description, 4000),
      status: oneOf(b.status, STATUSES, "upcoming"),
      published: b.published !== false,
      ...opt("address", str(b.address, 240)), ...opt("mapUrl", map.value), ...opt("registrationUrl", reg.value),
      ...opt("cpdPoints", Number.isFinite(cpd) && cpd > 0 && cpd <= 100 ? Math.round(cpd * 10) / 10 : 0),
      ...opt("contactEmail", email.toLowerCase()), ...opt("contactPhone", phone),
      ...(rooms.length ? { rooms } : {}), ...(sponsors.length ? { sponsors } : {}), ...(resources.length ? { resources } : {}),
      ...(announcements.length ? { announcements } : {}),
      ...(guests.length ? { guests } : {}),
      ...(validFileId(b.banner) ? { banner: b.banner } : {}),
    },
  };
}

export const MAX_GUESTS = 150;
export const validGuestId = (id: unknown): id is string => typeof id === "string" && /^g[0-9a-f]{10}$/.test(id);
const LINKEDIN = /^https:\/\/([a-z]{2,3}\.)?linkedin\.com\/\S+$/i;

/** One event-only speaker. */
export function cleanGuest(x: unknown, id: string): Result<Guest> {
  const o = (x ?? {}) as Record<string, unknown>;
  if (!validGuestId(id)) return { ok: false, error: "Bad speaker id." };
  const name = str(o.name, 80);
  if (!name) return { ok: false, error: "Enter the speaker's name." };
  const li = httpsUrl(o.linkedin);
  if (li === null || (li && !LINKEDIN.test(li))) return { ok: false, error: "LinkedIn: paste the profile link (https://linkedin.com/in/…)." };
  return { ok: true, value: {
    id, name, title: str(o.title, 120), organization: str(o.organization, 120), bio: str(o.bio, 3000),
    ...(li ? { linkedin: li } : {}), ...(validFileId(o.photo) ? { photo: o.photo } : {}),
  } };
}

export function cleanSession(b: Record<string, unknown>, ev: SblEvent, memberIds: Set<string>): Result<Omit<Session, "id" | "slides">> {
  const title = str(b.title, 160);
  if (!title) return { ok: false, error: "Enter the session title." };
  const day = Math.max(1, Math.min(ev.days.length, Math.round(Number(b.day) || 1)));
  const start = time(b.start, "09:00"), end = time(b.end, "10:00");
  if (end <= start) return { ok: false, error: "The session must end after it starts." };
  const delivery = oneOf<DeliveryMethod>(b.delivery, ["native", "external"], "native");
  const meetingUrl = str(b.meetingUrl, 500);
  if (delivery === "external" && !/^https:\/\/\S+$/.test(meetingUrl)) return { ok: false, error: "Enter the meeting link (https://…)." };
  const speakerIds = [...new Set((Array.isArray(b.speakerIds) ? b.speakerIds : []).filter((x): x is string => typeof x === "string" && (memberIds.has(x) || Boolean(ev.guests?.some(g => g.id === x)))))].slice(0, 20);
  const rolesIn = (b.speakerRoles && typeof b.speakerRoles === "object" ? b.speakerRoles : {}) as Record<string, unknown>;
  const areas = PRACTICE_AREAS.filter(a => Array.isArray(b.areas) && b.areas.includes(a)).slice(0, 4);
  const speakerRoles = Object.fromEntries(speakerIds.map(id => [id, str(rolesIn[id], 40) || "Speaker"]));
  return {
    ok: true,
    value: {
      eventSlug: ev.slug, title, topic: str(b.topic, 300), day, start, end,
      ...(str(b.description, 4000) ? { description: str(b.description, 4000) } : {}),
      room: str(b.room, 80),
      track: oneOf(b.track, TRACKS, "Plenary"),
      status: oneOf(b.status, STATUSES, "upcoming"),
      delivery,
      ...(delivery === "external" ? { platform: oneOf<ExternalPlatform>(b.platform, ["zoom", "meet", "other"], "other"), meetingUrl } : {}),
      speakerIds, speakerRoles,
      ...(areas.length ? { areas } : {}),
    },
  };
}

// ---------- events & sessions (organisers) ----------
export async function realEvents(): Promise<SblEvent[]> {
  return (await list<EventRow>("events")).map(r => ({ ...parse<Omit<SblEvent, "slug">>(r.data, {} as Omit<SblEvent, "slug">), slug: r.$id }));
}

export async function createEvent(input: Record<string, unknown>): Promise<Result<SblEvent>> {
  await freshBodies();
  const c = cleanEvent({ ...input, published: input.published === true }); // new events start as drafts
  if (!c.ok) return c;
  const existing = new Set((await list<EventRow>("events")).map(r => r.$id));
  let slug = slugify(c.value.shortTitle) || "event";
  if (existing.has(slug)) slug = `${slug.slice(0, 23)}-${suffix()}`;
  await put("events", slug, { data: JSON.stringify(c.value), sort: Date.now() });
  invalidateProgramme();
  return { ok: true, value: { ...c.value, slug } };
}

/** Update an event. Fields left out of `b` keep their stored values. */
export async function updateEvent(slug: string, b: Record<string, unknown>): Promise<Result<SblEvent>> {
  const row = await get<EventRow>("events", slug);
  if (!row) return { ok: false, error: "No such event." };
  await freshBodies();
  const stored = parse<Record<string, unknown>>(row.data, {});
  const c = cleanEvent({ ...stored, ...b });
  if (!c.ok) return c;
  await put("events", slug, { data: JSON.stringify(c.value) });
  if (typeof stored.banner === "string" && stored.banner !== c.value.banner) await dropFiles([stored.banner]);
  invalidateProgramme();
  return { ok: true, value: { ...c.value, slug } };
}

// ---------- NBA bodies (organisers) ----------
const BODIES_KEY = "bodies";
export const MAX_BODIES = 60, MAX_DIRECTORS = 40;

/** The stored list, or the built-in one if nobody has edited it yet. */
export async function loadBodies(): Promise<Body[]> {
  const row = await get<Row & { value: string }>("app_settings", BODIES_KEY);
  const list = row ? parse<Body[]>(row.value, []) : [];
  return Array.isArray(list) && list.length ? list : BUILT_IN_BODIES;
}
/** This server may not have seen a body created elsewhere a moment ago. */
const freshBodies = async () => setBodies(await loadBodies());
async function storeBodies(list: Body[]) {
  await put("app_settings", BODIES_KEY, { value: JSON.stringify(list), updated_ms: Date.now() });
  setBodies(list);
  invalidateProgramme();
}

export function cleanBody(b: Record<string, unknown>, id: string): Result<Body> {
  const name = str(b.name, 100), short = str(b.short, 12);
  if (!name) return { ok: false, error: "Enter the body’s name." };
  if (!short) return { ok: false, error: "Enter a short name, e.g. SBL." };
  const directors: Director[] = [];
  for (const x of (Array.isArray(b.directors) ? b.directors : []).slice(0, MAX_DIRECTORS)) {
    const o = (x ?? {}) as Record<string, unknown>, who = str(o.name, 80), role = str(o.role, 80), photo = validFileId(o.photo) ? o.photo : undefined;
    if (!who && !role && !photo) continue; // an empty line in the form
    if (!who) return { ok: false, error: "Every director needs a name." };
    directors.push({ name: who, role, ...(photo ? { photo } : {}) });
  }
  return { ok: true, value: { id, short, name, ...(str(b.tagline, 120) ? { tagline: str(b.tagline, 120) } : {}), about: str(b.about, 3000), ...(validFileId(b.image) ? { image: b.image } : {}), ...(directors.length ? { directors } : {}) } };
}

const bodyFiles = (b: Body) => [b.image, ...(b.directors ?? []).map(d => d.photo)].filter((f): f is string => Boolean(f));

/** Create (id null) or edit a body. The id is made from the short name and never changes. */
export async function saveBody(id: string | null, b: Record<string, unknown>): Promise<Result<Body>> {
  const list = await loadBodies();
  const before = id === null ? undefined : list.find(x => x.id === id);
  if (id !== null && !before) return { ok: false, error: "No such body." };
  if (!before && list.length >= MAX_BODIES) return { ok: false, error: `At most ${MAX_BODIES} bodies.` };
  const c = cleanBody({ ...before, ...b }, before?.id ?? "");
  if (!c.ok) return c;
  const same = (x: string, y: string) => x.toLowerCase() === y.toLowerCase();
  if (list.some(x => x.id !== before?.id && (same(x.name, c.value.name) || same(x.short, c.value.short)))) return { ok: false, error: "Another body already has that name or short name." };
  if (!before) {
    const base = slugify(c.value.short).slice(0, 14).replace(/-$/, "") || "body";
    c.value.id = base === "new" || list.some(x => x.id === base) ? `${base}-${suffix()}` : base; // /organiser/bodies/new is the form
  }
  await storeBodies(before ? list.map(x => x.id === before.id ? c.value : x) : [...list, c.value]);
  if (before) { const keep = new Set(bodyFiles(c.value)); await dropFiles(bodyFiles(before).filter(f => !keep.has(f))); }
  return c;
}

/** Remove a body that no event belongs to. SBL stays: older events without a body count as its. */
export async function deleteBody(id: string): Promise<Result<null>> {
  const list = await loadBodies(), gone = list.find(b => b.id === id);
  if (!gone) return { ok: true, value: null };
  if (id === DEFAULT_BODY) return { ok: false, error: "This body can’t be deleted." };
  if ((await realEvents()).some(e => e.body === id)) return { ok: false, error: "This body has events. Move or delete them first." };
  await storeBodies(list.filter(b => b.id !== id));
  await dropFiles(bodyFiles(gone));
  return { ok: true, value: null };
}

// ---------- announcements ----------
export async function addAnnouncement(slug: string, b: Record<string, unknown>): Promise<Result<Announcement>> {
  const row = await get<EventRow>("events", slug);
  if (!row) return { ok: false, error: "No such event." };
  const title = str(b.title, 140);
  if (!title) return { ok: false, error: "Write a headline." };
  const url = httpsUrl(b.url); if (url === null) return { ok: false, error: "Link: enter a web address (https://…)." };
  const a: Announcement = { id: "an" + randomBytes(4).toString("hex"), title, at: Date.now(), ...(str(b.body, 1000) ? { body: str(b.body, 1000) } : {}), ...(url ? { url } : {}), ...(b.pinned === true ? { pinned: true } : {}) };
  const stored = parse<Record<string, unknown>>(row.data, {});
  const list = [a, ...((stored.announcements as Announcement[] | undefined) ?? [])].slice(0, 100);
  const r = await updateEvent(slug, { announcements: list });
  return r.ok ? { ok: true, value: a } : r;
}
export async function editAnnouncement(slug: string, id: string, patch: { pinned?: boolean; remove?: boolean }): Promise<Result<null>> {
  const row = await get<EventRow>("events", slug);
  if (!row) return { ok: false, error: "No such event." };
  const list = (parse<Record<string, unknown>>(row.data, {}).announcements as Announcement[] | undefined) ?? [];
  if (!list.some(a => a.id === id)) return { ok: false, error: "No such announcement." };
  const next = patch.remove ? list.filter(a => a.id !== id) : list.map(a => a.id === id ? { ...a, pinned: Boolean(patch.pinned) || undefined } : a);
  const r = await updateEvent(slug, { announcements: next });
  return r.ok ? { ok: true, value: null } : r;
}

/** Quick status change from the event console. */
export async function setSessionStatus(id: string, status: unknown): Promise<Result<null>> {
  if (!STATUSES.includes(status as SessionStatus)) return { ok: false, error: "Unknown status." };
  const row = await get<SessionRow>("sessions", id);
  if (!row) return { ok: false, error: "No such session." };
  const d = parse<Record<string, unknown>>(row.data, {});
  await put("sessions", id, { data: JSON.stringify({ ...d, status }) });
  invalidateProgramme();
  return { ok: true, value: null };
}

export async function deleteEvent(slug: string) {
  const sessions = (await list<SessionRow>("sessions")).filter(r => r.event_slug === slug);
  for (const s of sessions) await deleteSession(s.$id);
  const ev = await eventFor(slug);
  await del("events", slug);
  if (ev) await dropFiles([ev.banner, ...(ev.guests ?? []).map(g => g.photo)].filter((f): f is string => Boolean(f)));
  invalidateProgramme();
}

// ---------- event-only speakers ----------
/** Add (no id) or edit a guest speaker. With `sessionId`, also put them on that session's line-up. */
export async function saveGuest(slug: string, b: Record<string, unknown>): Promise<Result<Guest>> {
  const row = await get<EventRow>("events", slug);
  if (!row) return { ok: false, error: "No such event." };
  const stored = parse<Record<string, unknown>>(row.data, {});
  const list = (Array.isArray(stored.guests) ? stored.guests : []) as Guest[];
  const editing = typeof b.id === "string" && b.id ? b.id : null;
  const before = editing ? list.find(g => g.id === editing) : undefined;
  if (editing && !before) return { ok: false, error: "That speaker was removed." };
  if (!editing && list.length >= MAX_GUESTS) return { ok: false, error: `At most ${MAX_GUESTS} speakers per event.` };
  const g = cleanGuest(b, editing ?? "g" + randomBytes(5).toString("hex"));
  if (!g.ok) return g;
  const next = editing ? list.map(x => x.id === editing ? g.value : x) : [...list, g.value];
  await freshBodies();
  const c = cleanEvent({ ...stored, guests: next });
  if (!c.ok) return c;
  await put("events", slug, { data: JSON.stringify(c.value) });
  if (before?.photo && before.photo !== g.value.photo) await dropFiles([before.photo]);
  invalidateProgramme();
  const sid = typeof b.sessionId === "string" ? b.sessionId : "";
  if (sid) {
    const s = await getRealSession(sid);
    if (s && s.eventSlug === slug && !s.speakerIds.includes(g.value.id)) {
      await updateSession(sid, { speakerIds: [...s.speakerIds, g.value.id], speakerRoles: { ...s.speakerRoles, [g.value.id]: str(b.role, 40) || (s.speakerIds.length ? "Panellist" : "Speaker") } });
    }
  }
  return { ok: true, value: g.value };
}

/** Remove a guest speaker from the event (and so from its sessions) and delete their headshot. */
export async function deleteGuest(slug: string, id: string): Promise<Result<null>> {
  const row = await get<EventRow>("events", slug);
  if (!row) return { ok: false, error: "No such event." };
  const stored = parse<Record<string, unknown>>(row.data, {});
  const list = (Array.isArray(stored.guests) ? stored.guests : []) as Guest[];
  const gone = list.find(g => g.id === id);
  if (!gone) return { ok: true, value: null };
  await put("events", slug, { data: JSON.stringify({ ...stored, guests: list.filter(g => g.id !== id) }) });
  if (gone.photo) await dropFiles([gone.photo]);
  invalidateProgramme();
  return { ok: true, value: null };
}

async function eventFor(slug: string): Promise<SblEvent | null> {
  const r = await get<EventRow>("events", slug);
  return r ? { ...parse<Omit<SblEvent, "slug">>(r.data, {} as Omit<SblEvent, "slug">), slug: r.$id } : null;
}
const memberIdSet = async () => new Set((await listMembers()).filter(m => m.active).map(m => m.id));

export async function createSession(b: Record<string, unknown>): Promise<Result<Session>> {
  const ev = await eventFor(str(b.eventSlug, 64));
  if (!ev) return { ok: false, error: "Choose an event." };
  const c = cleanSession(b, ev, await memberIdSet());
  if (!c.ok) return c;
  const id = `${slugify(c.value.title).slice(0, 26) || "session"}-${suffix()}`;
  await put("sessions", id, { event_slug: ev.slug, data: JSON.stringify(c.value), sort: 0 });
  invalidateProgramme();
  return { ok: true, value: { ...c.value, id, slides: [] } };
}

export async function getRealSession(id: string): Promise<Session | null> {
  const r = await get<SessionRow>("sessions", id);
  return r ? { ...parse<Partial<Session>>(r.data, {}), id: r.$id, eventSlug: r.event_slug, slides: [] } as Session : null;
}

export async function updateSession(id: string, b: Record<string, unknown>): Promise<Result<Session>> {
  const cur = await getRealSession(id);
  if (!cur) return { ok: false, error: "No such session." };
  const ev = await eventFor(cur.eventSlug);
  if (!ev) return { ok: false, error: "No such event." };
  const c = cleanSession({ ...cur, ...b }, ev, await memberIdSet());
  if (!c.ok) return c;
  await put("sessions", id, { event_slug: ev.slug, data: JSON.stringify(c.value) });
  invalidateProgramme();
  return { ok: true, value: { ...c.value, id, slides: [] } };
}

export async function deleteSession(id: string) {
  await deleteDeck(id);
  await del("sessions", id);
  invalidateProgramme();
}

// ---------- slide decks ----------
export const newFileId = () => "p" + randomBytes(12).toString("hex");
export const validFileId = (f: unknown): f is string => typeof f === "string" && /^p[0-9a-f]{24}$/.test(f);

export async function getDeck(sessionId: string): Promise<Deck | null> {
  const r = await get<DeckRow>("slide_decks", sessionId);
  return r ? toDeck(r) : null;
}

export async function storePage(bytes: Uint8Array, type: string): Promise<string> {
  const f = newFileId();
  if (appwriteEnabled()) await uploadFile(BUCKET, f, bytes, type, `${f}.${type === "image/webp" ? "webp" : type === "image/png" ? "png" : "jpg"}`);
  else memFiles.set(f, { bytes, type });
  return f;
}

export async function readPage(f: string): Promise<{ body: BodyInit; type: string } | null> {
  if (!appwriteEnabled()) { const m = memFiles.get(f); return m ? { body: m.bytes as BodyInit, type: m.type } : null; }
  const res = await viewFile(BUCKET, f);
  return res ? { body: res.body as BodyInit, type: res.headers.get("content-type") ?? "image/webp" } : null;
}

const dropFiles = async (fs: string[]) => {
  for (const f of fs) {
    try { if (appwriteEnabled()) await deleteFile(BUCKET, f); else memFiles.delete(f); } catch (e) { console.error("slide cleanup", f, e); }
  }
};

/** Delete a stored image (banner, headshot, profile picture); errors are logged, not thrown. */
export const deleteStoredFile = (f: string | undefined) => f && validFileId(f) ? dropFiles([f]) : Promise.resolve();

/** Replace a session's deck. The go-live switch is kept as the organiser set it. */
export async function saveDeck(sessionId: string, name: string, pagesIn: unknown, by: string): Promise<Result<Deck>> {
  if (!Array.isArray(pagesIn) || !pagesIn.length) return { ok: false, error: "No pages uploaded." };
  if (pagesIn.length > MAX_PAGES) return { ok: false, error: `At most ${MAX_PAGES} pages.` };
  const pages: DeckPage[] = [];
  for (const p of pagesIn) {
    const o = (p ?? {}) as Record<string, unknown>;
    if (!validFileId(o.f)) return { ok: false, error: "Upload incomplete. Try again." };
    pages.push({ f: o.f, w: Math.max(1, Math.round(Number(o.w) || 1600)), h: Math.max(1, Math.round(Number(o.h) || 900)) });
  }
  const old = await getDeck(sessionId);
  const deck: Deck = { sessionId, name: str(name, 200) || "Slides", pages, live: old?.live ?? false, uploadedBy: by, updatedMs: Date.now() };
  await put("slide_decks", sessionId, { name: deck.name, pages: JSON.stringify(pages), live: deck.live, uploaded_by: by, updated_ms: deck.updatedMs });
  const keep = new Set(pages.map(p => p.f));
  if (old) await dropFiles(old.pages.map(p => p.f).filter(f => !keep.has(f)));
  invalidateProgramme();
  return { ok: true, value: deck };
}

export async function setDeckLive(sessionId: string, live: boolean): Promise<Deck | null> {
  const d = await getDeck(sessionId);
  if (!d) return null;
  await put("slide_decks", sessionId, { live, updated_ms: Date.now() });
  invalidateProgramme();
  return { ...d, live };
}

export async function deleteDeck(sessionId: string) {
  const d = await getDeck(sessionId);
  if (!d) return;
  await del("slide_decks", sessionId);
  await dropFiles(d.pages.map(p => p.f));
  invalidateProgramme();
}
