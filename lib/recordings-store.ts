import "server-only";
import { appwriteEnabled, createRow, getRow, isConflict, listRows, rowId, updateRow, upsertRow, type Row } from "@/lib/appwrite";
import { audioRenditionReady, getAsset, listLiveAssets, listUploadedAssets, muxConfigured, pickPlayback, playbackUrl, sessionFromPassthrough, type MuxAsset } from "@/lib/mux";
import { transcribeUrl } from "@/lib/transcript/deepgram";
import { packSegments, unpackSegments, type Segment } from "@/lib/transcript/model";
import { getEvent, getSession } from "@/lib/data";
import { loadProgramme } from "@/lib/programme-store";

/**
 * Real recordings (Mux assets from the conference live stream), linked to the
 * session that was on air, with their Deepgram transcript.
 * Tables: recordings, recording_transcripts, app_settings (row "on_air").
 */
export type TranscriptStatus = "none" | "pending" | "ready" | "failed";
export type RecordingRow = Row & {
  asset_id: string; session_id: string | null; title: string | null; playback_id: string | null;
  status: string; duration: number | null; created_ms: number; audio_ready: boolean;
  transcript_status: TranscriptStatus; transcript_error: string | null; hidden: boolean;
};
export type StoredRecording = {
  id: string; assetId: string; sessionId: string | null; title: string | null; status: string;
  durationSec: number; createdMs: number; audioReady: boolean; transcriptStatus: TranscriptStatus;
  transcriptError: string | null; hidden: boolean;
};

const toRec = (r: RecordingRow): StoredRecording => ({
  id: r.$id, assetId: r.asset_id, sessionId: r.session_id, title: r.title, status: r.status,
  durationSec: r.duration ?? 0, createdMs: r.created_ms, audioReady: r.audio_ready,
  transcriptStatus: r.transcript_status, transcriptError: r.transcript_error, hidden: r.hidden,
});

// Memory fallback (local development without Appwrite).
const mem = { recs: new Map<string, RecordingRow>(), tx: new Map<string, string>(), onAir: null as OnAir | null };

export const recordingIdFor = (assetId: string) => rowId("mux-asset", assetId);

// ---------- On air ----------

export type OnAir = { sessionId: string | null; since: number };

export async function getOnAir(): Promise<OnAir> {
  if (!appwriteEnabled()) return mem.onAir ?? { sessionId: null, since: 0 };
  const row = await getRow<Row & { value: string }>("app_settings", "on_air");
  return row ? JSON.parse(row.value) as OnAir : { sessionId: null, since: 0 };
}

export async function setOnAir(sessionId: string | null): Promise<OnAir> {
  const v: OnAir = { sessionId, since: Date.now() };
  if (appwriteEnabled()) await upsertRow("app_settings", "on_air", { value: JSON.stringify(v), updated_ms: v.since });
  else mem.onAir = v;
  return v;
}

// ---------- Recordings ----------

export async function listRecordings(opts: { includeHidden?: boolean } = {}): Promise<StoredRecording[]> {
  const rows = appwriteEnabled() ? await listRows<RecordingRow>("recordings", []) : [...mem.recs.values()];
  return rows.map(toRec).filter(r => opts.includeHidden || !r.hidden).sort((a, b) => b.createdMs - a.createdMs);
}

async function getRec(id: string): Promise<RecordingRow | null> {
  return appwriteEnabled() ? getRow<RecordingRow>("recordings", id) : mem.recs.get(id) ?? null;
}
export const getRecordingById = async (id: string) => { const r = await getRec(id); return r ? toRec(r) : null; };

async function patchRec(id: string, data: Partial<RecordingRow>) {
  if (appwriteEnabled()) await updateRow("recordings", id, data);
  else { const r = mem.recs.get(id); if (r) mem.recs.set(id, { ...r, ...data }); }
}

/**
 * Create or refresh the row for a Mux asset. A new row is linked to the session
 * on air at that moment; organisers can change it later.
 */
export async function upsertFromAsset(a: MuxAsset): Promise<StoredRecording> {
  const id = recordingIdFor(a.id);
  const live = {
    playback_id: pickPlayback(a.playback_ids)?.id ?? null,
    status: a.status,
    duration: a.duration ?? null,
    audio_ready: audioRenditionReady(a),
  };
  const existing = await getRec(id);
  if (existing) {
    await patchRec(id, { ...live, audio_ready: existing.audio_ready || live.audio_ready });
    return toRec({ ...existing, ...live, audio_ready: existing.audio_ready || live.audio_ready });
  }
  // Uploaded files name their session; live recordings take the session on air.
  const wanted = sessionFromPassthrough(a.passthrough) ?? (await getOnAir()).sessionId;
  await loadProgramme();
  const sessionId = wanted && getSession(wanted) ? wanted : null;
  const row = {
    asset_id: a.id, session_id: sessionId, title: null, ...live,
    created_ms: Date.parse(a.created_at) || (Number(a.created_at) * 1000) || Date.now(),
    transcript_status: "none" as TranscriptStatus, transcript_error: null, hidden: false,
  };
  if (appwriteEnabled()) {
    try { await createRow("recordings", id, row); }
    catch (e) { if (!isConflict(e)) throw e; return upsertFromAsset(a); } // created concurrently by another event
  } else mem.recs.set(id, { $id: id, ...row });
  return toRec({ $id: id, ...row } as RecordingRow);
}

export async function markAudioReady(assetId: string) {
  const id = recordingIdFor(assetId);
  if (await getRec(id)) await patchRec(id, { audio_ready: true });
}

export type RecordingPatch = { sessionId?: string | null; title?: string | null; hidden?: boolean };
export async function updateRecording(id: string, p: RecordingPatch): Promise<StoredRecording | null> {
  const r = await getRec(id);
  if (!r) return null;
  const data: Partial<RecordingRow> = {};
  if (p.sessionId !== undefined) await loadProgramme();
  if (p.sessionId !== undefined) data.session_id = p.sessionId && getSession(p.sessionId) ? p.sessionId : null;
  if (p.title !== undefined) data.title = p.title?.trim().slice(0, 200) || null;
  if (p.hidden !== undefined) data.hidden = p.hidden;
  await patchRec(id, data);
  return toRec({ ...r, ...data });
}

/** Bring in any recordings the webhook missed. */
export async function syncFromMux(): Promise<number> {
  const [live, uploaded] = await Promise.all([listLiveAssets(), listUploadedAssets()]);
  const assets = [...new Map([...live, ...uploaded].map(a => [a.id, a])).values()];
  for (const a of assets) await upsertFromAsset(a);
  return assets.length;
}

/**
 * Move unfinished recordings along without relying on the webhook: refresh
 * their state from Mux and claim the transcription of any whose audio file is
 * ready. Returns the ids to transcribe (run them after replying).
 */
export async function advancePending(maxAgeMs = 2 * 86400_000): Promise<string[]> {
  if (!muxConfigured()) return [];
  const recent = (await listRecordings({ includeHidden: true }))
    .filter(r => Date.now() - r.createdMs < maxAgeMs && r.status !== "errored" && (r.status !== "ready" || !r.audioReady || r.transcriptStatus === "none"))
    .slice(0, 5);
  const start: string[] = [];
  for (const r of recent) {
    try {
      const fresh = await upsertFromAsset(await getAsset(r.assetId));
      if (fresh.audioReady && fresh.transcriptStatus === "none" && await claimTranscription(fresh.id)) start.push(fresh.id);
    } catch (e) { console.error("advancePending", r.id, e); }
  }
  return start;
}

/** Mark a recording as being transcribed, unless that already started. */
export async function claimTranscription(id: string): Promise<boolean> {
  const r = await getRec(id);
  if (!r || r.transcript_status === "pending" || r.transcript_status === "ready") return false;
  await patchRec(id, { transcript_status: "pending", transcript_error: null });
  return true;
}

/** Signed HLS URL for playback by a signed-in member. */
export async function recordingSrc(r: StoredRecording): Promise<string | null> {
  const row = await getRec(r.id);
  return row?.playback_id ? playbackUrl({ id: row.playback_id, policy: "signed" }) : null;
}

/** Members only get recordings that are shown, linked to a session, and in a published event. Call loadProgramme() first. */
export function visibleToMembers(r: Pick<StoredRecording, "hidden" | "sessionId">): boolean {
  const s = !r.hidden && r.sessionId ? getSession(r.sessionId) : null;
  return Boolean(s && getEvent(s.eventSlug)?.published !== false);
}

// ---------- Transcripts ----------

export async function getTranscript(id: string): Promise<Segment[] | null> {
  const text = appwriteEnabled()
    ? (await getRow<Row & { segments: string }>("recording_transcripts", id))?.segments
    : mem.tx.get(id);
  return text ? unpackSegments(text) : null;
}

/**
 * Transcribe a recording's audio.m4a with Deepgram (speaker detection on) and
 * store it. Takes about a minute per few hours of audio.
 */
export async function transcribeRecording(id: string): Promise<TranscriptStatus> {
  const key = process.env.DEEPGRAM_API_KEY;
  const row = await getRec(id);
  if (!row) return "failed";
  if (!key) { await patchRec(id, { transcript_status: "failed", transcript_error: "DEEPGRAM_API_KEY is not set." }); return "failed"; }
  await patchRec(id, { transcript_status: "pending", transcript_error: null });
  try {
    const asset = await getAsset(row.asset_id);
    const p = pickPlayback(asset.playback_ids);
    if (!p) throw new Error("Recording has no playback id.");
    if (!audioRenditionReady(asset)) throw new Error("Mux hasn't finished the audio file yet. Try again in a few minutes.");
    const url = await playbackUrl(p, "audio.m4a");
    if (!url) throw new Error("No playback signing key.");
    const segments = await transcribeUrl(url, key);
    const packed = packSegments(segments);
    if (appwriteEnabled()) await upsertRow("recording_transcripts", id, { segments: packed, updated_ms: Date.now() });
    else mem.tx.set(id, packed);
    await patchRec(id, { transcript_status: "ready", transcript_error: null, audio_ready: true, duration: asset.duration ?? row.duration });
    return "ready";
  } catch (e) {
    console.error("transcribe", id, e);
    await patchRec(id, { transcript_status: "failed", transcript_error: String((e as Error).message ?? e).slice(0, 300) });
    return "failed";
  }
}
