import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { appwriteEnabled, deleteFile, deleteRow, getRow, listRows, upsertRow, uploadFile, viewFile, type Row } from "@/lib/appwrite";
import { listMembers, type Member } from "@/lib/auth/members";
import { listQuizRows, summaries, type QuizRow } from "@/lib/quiz-store";
import { SAMPLE_PROGRAMME, setProgramme, type DeliveryMethod, type EventKind, type ExternalPlatform, type Programme, type SblEvent, type Session, type SessionStatus, type Slide, type Speaker } from "@/lib/data";

/**
 * The organisers' programme, stored in Appwrite:
 *   events       (row id = event slug)  data: JSON of the event
 *   sessions     (row id = session id)  event_slug, data: JSON of the session (no slides)
 *   slide_decks  (row id = session id)  pages: JSON [{f, w, h}], live, name
 *   members.profile                     speaker title / organisation / bio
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
const mem: Record<string, Map<string, Row>> = { events: new Map(), sessions: new Map(), slide_decks: new Map() };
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
});

/** Build the programme from rows (pure; exported for tests). */
export function buildProgramme(evRows: EventRow[], sesRows: SessionRow[], deckRows: DeckRow[], members: Member[], quizRows: QuizRow[] = []): Programme {
  const liveDecks = new Map(deckRows.map(toDeck).filter(d => d.live && d.pages.length).map(d => [d.sessionId, d]));
  const withDecks = (list: Session[]) => list.map(s => liveDecks.has(s.id) ? { ...s, slides: deckSlides(liveDecks.get(s.id)!) } : s);

  let p: Omit<Programme, "v">;
  if (!evRows.length) {
    p = { ...SAMPLE_PROGRAMME, sessions: withDecks(SAMPLE_PROGRAMME.sessions), quizzes: [...SAMPLE_PROGRAMME.quizzes, ...summaries(quizRows)] };
  } else {
    const events = evRows
      .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || a.$id.localeCompare(b.$id))
      .map(r => ({ ...parse<Omit<SblEvent, "slug">>(r.data, {} as Omit<SblEvent, "slug">), slug: r.$id }));
    const slugs = new Set(events.map(e => e.slug));
    const byId = new Map(members.filter(m => m.active).map(m => [m.id, m]));
    const sessions = sesRows
      .filter(r => slugs.has(r.event_slug))
      .map(r => {
        const d = parse<Partial<Session>>(r.data, {});
        const speakerIds = (d.speakerIds ?? []).filter(id => byId.has(id));
        return { ...d, id: r.$id, eventSlug: r.event_slug, speakerIds, slides: [] } as Session;
      })
      .sort((a, b) => a.day - b.day || a.start.localeCompare(b.start) || a.title.localeCompare(b.title));
    const used = new Set(sessions.flatMap(s => s.speakerIds));
    const speakers = [...used].map(id => speakerFromMember(byId.get(id)!));
    p = { events, sessions: withDecks(sessions), speakers, quizzes: summaries(quizRows), sample: false };
  }
  const v = createHash("sha1").update(JSON.stringify(p)).digest("hex").slice(0, 12);
  return { ...p, v };
}

/** Load (10 s cache per server instance) and install the programme. */
export async function loadProgramme(fresh = false): Promise<Programme> {
  if (!fresh && cache && Date.now() - cache.at < TTL) { setProgramme(cache.p); return cache.p; }
  const [ev, ses, decks, members, quizRows] = await Promise.all([
    list<EventRow>("events"), list<SessionRow>("sessions"), list<DeckRow>("slide_decks"), listMembers(), listQuizRows(),
  ]);
  const p = buildProgramme(ev, ses, decks, members, quizRows);
  cache = { at: Date.now(), p };
  setProgramme(p);
  return p;
}

/** What a signed-out visitor (open Q&A link) may see: titles and times only. */
export const publicProgramme = (p: Programme): Programme => ({
  ...p,
  speakers: [],
  quizzes: [],
  sessions: p.sessions.map(s => ({ ...s, speakerIds: [], speakerRoles: {}, slides: [], meetingUrl: undefined, recordingId: undefined })),
});

// ---------- validation ----------
const str = (v: unknown, max: number) => typeof v === "string" ? v.trim().slice(0, max) : "";
const oneOf = <T extends string>(v: unknown, opts: readonly T[], d: T): T => opts.includes(v as T) ? v as T : d;
const STATUSES: SessionStatus[] = ["upcoming", "live", "ended"];
const time = (v: unknown, d: string) => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : d;

export const slugify = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s_]+/g, "-").replace(/-+/g, "-").slice(0, 28).replace(/-$/, "");
const suffix = () => randomBytes(2).toString("hex");

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

export function cleanEvent(b: Record<string, unknown>): Result<Omit<SblEvent, "slug">> {
  const title = str(b.title, 160);
  if (!title) return { ok: false, error: "Enter the event title." };
  const shortTitle = str(b.shortTitle, 40) || title.slice(0, 40);
  const rawDays = Array.isArray(b.days) ? b.days.slice(0, 14) : [];
  const days = rawDays.map((d, i) => {
    const o = (d ?? {}) as Record<string, unknown>;
    return { day: i + 1, label: str(o.label, 20) || `Day ${i + 1}`, date: str(o.date, 20) };
  });
  return {
    ok: true,
    value: {
      title, shortTitle,
      kind: oneOf<EventKind>(b.kind, ["conference", "webinar"], "conference"),
      monogram: (str(b.monogram, 3) || initials(shortTitle)).toUpperCase(),
      hue: Number.isFinite(b.hue) ? Math.round(Number(b.hue)) % 360 : 226,
      dateLabel: str(b.dateLabel, 40),
      days: days.length ? days : [{ day: 1, label: "Day 1", date: "" }],
      venue: str(b.venue, 160),
      description: str(b.description, 2000),
      status: oneOf(b.status, STATUSES, "upcoming"),
    },
  };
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
  const speakerIds = [...new Set((Array.isArray(b.speakerIds) ? b.speakerIds : []).filter((x): x is string => typeof x === "string" && memberIds.has(x)))].slice(0, 20);
  const rolesIn = (b.speakerRoles && typeof b.speakerRoles === "object" ? b.speakerRoles : {}) as Record<string, unknown>;
  const speakerRoles = Object.fromEntries(speakerIds.map(id => [id, str(rolesIn[id], 40) || "Speaker"]));
  return {
    ok: true,
    value: {
      eventSlug: ev.slug, title, topic: str(b.topic, 300), day, start, end,
      room: str(b.room, 80),
      track: oneOf(b.track, TRACKS, "Plenary"),
      status: oneOf(b.status, STATUSES, "upcoming"),
      delivery,
      ...(delivery === "external" ? { platform: oneOf<ExternalPlatform>(b.platform, ["zoom", "meet", "other"], "other"), meetingUrl } : {}),
      speakerIds, speakerRoles,
    },
  };
}

// ---------- events & sessions (organisers) ----------
export async function realEvents(): Promise<SblEvent[]> {
  return (await list<EventRow>("events")).map(r => ({ ...parse<Omit<SblEvent, "slug">>(r.data, {} as Omit<SblEvent, "slug">), slug: r.$id }));
}

export async function createEvent(b: Record<string, unknown>): Promise<Result<SblEvent>> {
  const c = cleanEvent(b);
  if (!c.ok) return c;
  const existing = new Set((await list<EventRow>("events")).map(r => r.$id));
  let slug = slugify(c.value.shortTitle) || "event";
  if (existing.has(slug)) slug = `${slug.slice(0, 23)}-${suffix()}`;
  await put("events", slug, { data: JSON.stringify(c.value), sort: Date.now() });
  invalidateProgramme();
  return { ok: true, value: { ...c.value, slug } };
}

export async function updateEvent(slug: string, b: Record<string, unknown>): Promise<Result<SblEvent>> {
  if (!(await get<EventRow>("events", slug))) return { ok: false, error: "No such event." };
  const c = cleanEvent(b);
  if (!c.ok) return c;
  await put("events", slug, { data: JSON.stringify(c.value) });
  invalidateProgramme();
  return { ok: true, value: { ...c.value, slug } };
}

export async function deleteEvent(slug: string) {
  const sessions = (await list<SessionRow>("sessions")).filter(r => r.event_slug === slug);
  for (const s of sessions) await deleteSession(s.$id);
  await del("events", slug);
  invalidateProgramme();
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
