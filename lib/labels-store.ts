import "server-only";
import { emptyLabels, type SpeakerLabels } from "./transcript/labels";

/**
 * Where organiser speaker labels are kept.
 * - Supabase (table speaker_labels) when SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are set.
 * - Otherwise in server memory: for local development and previews ONLY. Memory is
 *   lost on redeploy and is not shared between Vercel instances.
 */
export const labelsPersistent = () => Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);

// Sample labels so the design preview shows named speakers.
const SEED: Record<string, SpeakerLabels> = {
  innovation: { speakers: { "0": { presenterId: "sp-2" }, "1": { presenterId: "sp-3" } }, segments: {} },
};

const g = globalThis as unknown as { __speakerLabels?: Map<string, SpeakerLabels> };
const memory = (g.__speakerLabels ??= new Map(Object.entries(structuredClone(SEED))));

async function supabase(path: string, init: RequestInit = {}) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  const res = await fetch(`${process.env.SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    cache: "no-store",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...init.headers },
  });
  if (!res.ok) throw new Error(`Supabase ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res;
}

export async function getLabels(sessionId: string): Promise<SpeakerLabels> {
  if (!labelsPersistent()) return memory.get(sessionId) ?? emptyLabels();
  const res = await supabase(`speaker_labels?session_id=eq.${encodeURIComponent(sessionId)}&select=labels,updated_at`);
  const rows = (await res.json()) as { labels: SpeakerLabels; updated_at: string }[];
  return rows[0] ? { ...rows[0].labels, updatedAt: rows[0].updated_at } : emptyLabels();
}

export async function saveLabels(sessionId: string, labels: SpeakerLabels): Promise<SpeakerLabels> {
  const saved = { speakers: labels.speakers, segments: labels.segments, updatedAt: new Date().toISOString() };
  if (!labelsPersistent()) { memory.set(sessionId, saved); return saved; }
  await supabase("speaker_labels?on_conflict=session_id", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ session_id: sessionId, labels: { speakers: saved.speakers, segments: saved.segments }, updated_at: saved.updatedAt }),
  });
  return saved;
}
