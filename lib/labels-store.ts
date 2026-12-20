import "server-only";
import { emptyLabels, type SpeakerLabels } from "./transcript/labels";
import { appwriteEnabled, getRow, upsertRow } from "./appwrite";

/**
 * Where organiser speaker labels are kept.
 * - Appwrite table speaker_labels (row id = session id) when Appwrite is configured.
 * - Otherwise in server memory: local development ONLY (lost on restart, not shared between instances).
 */
export const labelsPersistent = appwriteEnabled;

// Sample labels so the local design preview shows named speakers.
const SEED: Record<string, SpeakerLabels> = {
  innovation: { speakers: { "0": { presenterId: "sp-2" }, "1": { presenterId: "sp-3" } }, segments: {} },
};

const g = globalThis as unknown as { __speakerLabels?: Map<string, SpeakerLabels> };
const memory = (g.__speakerLabels ??= new Map(Object.entries(structuredClone(SEED))));

export async function getLabels(sessionId: string): Promise<SpeakerLabels> {
  if (!labelsPersistent()) return memory.get(sessionId) ?? emptyLabels();
  const row = await getRow<{ $id: string; labels: string; updated_at: string }>("speaker_labels", sessionId);
  if (!row) return emptyLabels();
  const parsed = JSON.parse(row.labels) as Pick<SpeakerLabels, "speakers" | "segments">;
  return { speakers: parsed.speakers ?? {}, segments: parsed.segments ?? {}, updatedAt: row.updated_at };
}

export async function saveLabels(sessionId: string, labels: SpeakerLabels): Promise<SpeakerLabels> {
  const saved = { speakers: labels.speakers, segments: labels.segments, updatedAt: new Date().toISOString() };
  if (!labelsPersistent()) { memory.set(sessionId, saved); return saved; }
  await upsertRow("speaker_labels", sessionId, { labels: JSON.stringify({ speakers: saved.speakers, segments: saved.segments }), updated_at: saved.updatedAt });
  return saved;
}
