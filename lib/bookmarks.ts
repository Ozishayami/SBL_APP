/**
 * Participant highlights ("bookmarks") on transcripts.
 *
 * A highlight is anchored by time (start/end seconds of the first and last word),
 * not by DOM position, so it survives transcript corrections and re-layout.
 * The quote text and speaker name are copied in at save time so the bookmarks
 * list works without reloading the transcript.
 *
 * Storage today: this device only (localStorage). Once attendee sign-in exists
 * the same records sync to the participant's account in Supabase.
 */

export type Highlight = {
  id: string;
  trackId: string;     // live session id or recording id (what /listen/[id] opens)
  sessionId: string;
  start: number;
  end: number;
  text: string;
  speaker: string;
  note?: string;
  createdAt: string;
};

export const STORAGE_KEY = "sbl-highlights-v1";
const MAX = 2000;

const isHighlight = (x: unknown): x is Highlight => {
  const h = x as Highlight;
  return !!h && typeof h.id === "string" && typeof h.trackId === "string" && typeof h.sessionId === "string"
    && Number.isFinite(h.start) && Number.isFinite(h.end) && h.end >= h.start
    && typeof h.text === "string" && typeof h.speaker === "string" && typeof h.createdAt === "string"
    && (h.note === undefined || typeof h.note === "string");
};

/** Parse stored data defensively; drops anything malformed. */
export function parseHighlights(raw: string | null): Highlight[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.filter(isHighlight).slice(0, MAX) : [];
  } catch {
    return [];
  }
}

/** Existing highlights on the same track that overlap or touch [start, end]. */
export function overlapping(list: Highlight[], trackId: string, start: number, end: number, gap = 0.05) {
  return list.filter(h => h.trackId === trackId && h.start <= end + gap && h.end >= start - gap);
}

/**
 * Add a highlight, merging it with any overlapping ones on the same track
 * (their notes are kept, joined). `textFor` rebuilds the quote for the merged range.
 */
export function addHighlight(
  list: Highlight[],
  h: Omit<Highlight, "id" | "createdAt">,
  textFor: (start: number, end: number) => string,
  now = new Date(),
  id = `h_${now.getTime().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
): Highlight[] {
  const hits = overlapping(list, h.trackId, h.start, h.end);
  const start = Math.min(h.start, ...hits.map(x => x.start));
  const end = Math.max(h.end, ...hits.map(x => x.end));
  const notes = hits.map(x => x.note?.trim()).filter(Boolean);
  const merged: Highlight = {
    ...h,
    id: hits[0]?.id ?? id,
    start,
    end,
    text: hits.length ? textFor(start, end) : h.text,
    createdAt: hits[0]?.createdAt ?? now.toISOString(),
    ...(notes.length ? { note: notes.join("\n") } : {}),
  };
  const rest = list.filter(x => !hits.includes(x));
  return [merged, ...rest].slice(0, MAX);
}

export const removeHighlight = (list: Highlight[], id: string) => list.filter(h => h.id !== id);

export const setNote = (list: Highlight[], id: string, note: string) =>
  list.map(h => (h.id === id ? { ...h, note: note.slice(0, 1000) || undefined } : h));

/** Highlight covering a word, if any. */
export const highlightAt = (list: Highlight[], trackId: string, wordStart: number, wordEnd: number) =>
  list.find(h => h.trackId === trackId && wordStart >= h.start - 0.001 && wordEnd <= h.end + 0.001);

/** Group by session, newest first within and across groups. */
export function groupBySession(list: Highlight[]) {
  const groups = new Map<string, Highlight[]>();
  for (const h of [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt))) {
    const g = groups.get(h.trackId) ?? [];
    g.push(h);
    groups.set(h.trackId, g);
  }
  return [...groups.entries()].map(([trackId, items]) => ({ trackId, sessionId: items[0].sessionId, items: items.sort((a, b) => a.start - b.start) }));
}
