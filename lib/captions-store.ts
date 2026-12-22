import "server-only";
import { appwriteEnabled, deleteRows, listRows, Q, rowId, upsertRow, type Row } from "@/lib/appwrite";
import type { Segment, TranscriptEvent } from "@/lib/transcript/model";

/**
 * Live captions for a session, written by the venue captions page and polled by
 * members. Table live_captions: one row per transcript segment (interim text is
 * overwritten until final); deletions are kept as tombstones so pollers see them.
 */
type CapRow = Row & { session_id: string; data: string; updated_ms: number; deleted?: boolean };
export type CaptionsDelta = { segments: Segment[]; deleted: string[]; now: number };

const mem = new Map<string, Map<string, { seg: Segment | null; at: number }>>();
let last = 0;
const tick = () => (last = Math.max(Date.now(), last + 1)); // strictly increasing per instance

const validSeg = (s: unknown): s is Segment => {
  const o = s as Segment;
  return Boolean(o && typeof o.id === "string" && o.id.length <= 60 && Array.isArray(o.words) && o.words.length <= 400 && typeof o.start === "number");
};

/** Apply transcript events (insert/update/delete) from the captioner. */
export async function applyCaptionEvents(sessionId: string, events: TranscriptEvent[]): Promise<number> {
  // Last write per segment wins within a batch.
  const latest = new Map<string, Segment | null>();
  for (const e of events.slice(0, 500)) {
    if ((e.op === "insert" || e.op === "update") && validSeg(e.segment)) latest.set(e.segment.id, e.segment);
    else if (e.op === "delete" && typeof e.id === "string") latest.set(e.id, null);
  }
  for (const [id, seg] of latest) {
    const at = tick();
    if (!appwriteEnabled()) {
      const m = mem.get(sessionId) ?? new Map();
      m.set(id, { seg, at }); mem.set(sessionId, m);
      continue;
    }
    await upsertRow("live_captions", rowId("cap", sessionId, id), {
      session_id: sessionId, updated_ms: at, deleted: seg === null,
      data: seg ? JSON.stringify(seg) : JSON.stringify({ id }),
    });
  }
  return latest.size;
}

/** Segments changed after `since` (ms). Polling with the returned `now` gives a complete stream. */
export async function captionsSince(sessionId: string, since: number): Promise<CaptionsDelta> {
  const now = Date.now() - 2000; // allow for clock skew between server instances
  const out: CaptionsDelta = { segments: [], deleted: [], now: Math.max(since, now) };
  if (!appwriteEnabled()) {
    for (const [id, v] of mem.get(sessionId) ?? []) {
      if (v.at <= since) continue;
      if (v.seg) out.segments.push(v.seg); else out.deleted.push(id);
    }
  } else {
    const rows = await listRows<CapRow>("live_captions", [Q.equal("session_id", sessionId), Q.greaterThan("updated_ms", since)], 5000);
    for (const r of rows) {
      const d = JSON.parse(r.data) as Segment;
      if (r.deleted) out.deleted.push(d.id); else out.segments.push(d);
    }
  }
  out.segments.sort((a, b) => a.start - b.start);
  return out;
}

/** In `deleted`, means "drop everything you have": members already reading when captions are cleared. */
export const CLEARED = "*";

export async function clearCaptions(sessionId: string) {
  if (!appwriteEnabled()) { mem.set(sessionId, new Map([[CLEARED, { seg: null, at: tick() }]])); return; }
  await deleteRows("live_captions", [Q.equal("session_id", sessionId)]);
  await upsertRow("live_captions", rowId("cap", sessionId, CLEARED), { session_id: sessionId, updated_ms: tick(), deleted: true, data: JSON.stringify({ id: CLEARED }) });
}
