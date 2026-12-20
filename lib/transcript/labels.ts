/**
 * Organiser speaker labels.
 *
 * Diarization only says "speaker 0, 1, 2…". Organisers attach real identities:
 *  - speakers: detected speaker index → presenter or a typed name
 *  - segments: one segment → presenter or name, to fix individual mistakes
 * Unlabelled speakers stay "Speaker N" (never guessed from presenter order).
 * Two detected voices assigned to the same person merge into one speaker.
 */
import type { Segment } from "./model";

export type Assignment = { presenterId?: string; name?: string };
export type SpeakerLabels = {
  speakers: Record<string, Assignment>; // key: detected speaker index ("0", "1", …)
  segments: Record<string, Assignment>; // key: segment id
  updatedAt?: string;
};

export const emptyLabels = (): SpeakerLabels => ({ speakers: {}, segments: {} });

export type Who = {
  key: string;            // identity key ("p:<presenterId>", "n:<name>", "d:<index>")
  presenterId?: string;
  name: string;           // display name (presenter name resolved by the caller)
  confirmed: boolean;     // set by an organiser, not just detected
  detected: number | null;
};

const identity = (a: Assignment | undefined, detected: number | null, presenterName: (id: string) => string | undefined): Who | null => {
  if (a?.presenterId) {
    const name = presenterName(a.presenterId);
    if (name) return { key: `p:${a.presenterId}`, presenterId: a.presenterId, name, confirmed: true, detected };
  }
  const n = a?.name?.trim();
  if (n) return { key: `n:${n.toLowerCase()}`, name: n, confirmed: true, detected };
  return null;
};

/**
 * Apply labels: returns segments re-numbered by resolved identity (so paragraphs
 * group by real person) plus a lookup from that number to who it is.
 */
export function applyLabels(segments: Segment[], labels: SpeakerLabels, presenterName: (id: string) => string | undefined) {
  const ids = new Map<string, number>();
  const who = new Map<number, Who>();
  const out = segments.map(seg => {
    const resolved =
      identity(labels.segments[seg.id], seg.speaker, presenterName) ??
      identity(seg.speaker === null ? undefined : labels.speakers[String(seg.speaker)], seg.speaker, presenterName) ??
      { key: `d:${seg.speaker ?? "?"}`, name: seg.speaker === null ? "Unknown speaker" : `Speaker ${seg.speaker + 1}`, confirmed: false, detected: seg.speaker };
    if (!ids.has(resolved.key)) { ids.set(resolved.key, ids.size); who.set(ids.size - 1, resolved); }
    const n = ids.get(resolved.key)!;
    return { ...seg, speaker: n, words: seg.words.map(w => ({ ...w, speaker: n })) };
  });
  return { segments: out, who: (i: number | null) => (i === null ? undefined : who.get(i)) };
}

/** Detected speakers with a sample quote, word count and first appearance, for the organiser screen. */
export function detectedSpeakers(segments: Segment[]) {
  const map = new Map<number | null, { index: number | null; words: number; first: number; quote: string }>();
  for (const s of segments) {
    const cur = map.get(s.speaker);
    const text = s.words.map(w => w.text).join(" ");
    if (!cur) map.set(s.speaker, { index: s.speaker, words: s.words.length, first: s.start, quote: text.slice(0, 120) });
    else cur.words += s.words.length;
  }
  return [...map.values()].sort((a, b) => a.first - b.first);
}

/** Validate untrusted input (API body). Returns null if invalid. */
export function parseLabels(input: unknown, presenterExists: (id: string) => boolean): SpeakerLabels | null {
  if (!input || typeof input !== "object") return null;
  const { speakers, segments } = input as Record<string, unknown>;
  const clean = (rec: unknown, keyOk: (k: string) => boolean): Record<string, Assignment> | null => {
    if (rec === undefined) return {};
    if (!rec || typeof rec !== "object" || Array.isArray(rec)) return null;
    const out: Record<string, Assignment> = {};
    const entries = Object.entries(rec as Record<string, unknown>);
    if (entries.length > 500) return null;
    for (const [k, v] of entries) {
      if (!keyOk(k) || !v || typeof v !== "object") return null;
      const { presenterId, name } = v as Record<string, unknown>;
      if (presenterId !== undefined && (typeof presenterId !== "string" || !presenterExists(presenterId))) return null;
      if (name !== undefined && (typeof name !== "string" || name.length > 80)) return null;
      const a: Assignment = {};
      if (presenterId) a.presenterId = presenterId;
      if (typeof name === "string" && name.trim()) a.name = name.trim();
      if (a.presenterId || a.name) out[k] = a;
    }
    return out;
  };
  const sp = clean(speakers, k => /^\d{1,3}$/.test(k));
  const sg = clean(segments, k => /^[\w.:-]{1,64}$/.test(k));
  return sp && sg ? { speakers: sp, segments: sg } : null;
}
