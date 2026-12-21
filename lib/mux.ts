import "server-only";
import { createHmac, createSign, timingSafeEqual } from "node:crypto";
import { appwriteEnabled, getRow, upsertRow, type Row } from "@/lib/appwrite";

/**
 * Minimal server-side Mux client (no SDK dependency).
 *
 * Env (server only, never NEXT_PUBLIC_):
 *   MUX_TOKEN_ID / MUX_TOKEN_SECRET  Mux access token (Mux Video read + write, System read + write)
 *   MUX_WEBHOOK_SECRET               signing secret of the Mux webhook endpoint
 *
 * The live stream and the playback signing key are created once by an organiser
 * (Organiser → Live audio → Set up) and stored in the Appwrite "app_settings" row
 * "mux". MUX_LIVE_STREAM_ID / MUX_SIGNING_KEY_ID / MUX_SIGNING_KEY_PRIVATE override
 * the stored values when set.
 *
 * Playback is SIGNED: only signed-in members get a short-lived token, so a copied
 * stream link stops working.
 */

// MUX_API_BASE exists only for automated tests against a stand-in server.
const API = process.env.MUX_API_BASE || "https://api.mux.com";
export const RTMP_URL = "rtmps://global-live.mux.com:443/app";

export const muxConfigured = () => Boolean(process.env.MUX_TOKEN_ID && process.env.MUX_TOKEN_SECRET);

async function mux<T>(path: string, init: RequestInit & { revalidate?: number } = {}): Promise<T> {
  const auth = Buffer.from(`${process.env.MUX_TOKEN_ID}:${process.env.MUX_TOKEN_SECRET}`).toString("base64");
  const { revalidate, ...rest } = init;
  const res = await fetch(`${API}${path}`, {
    ...rest,
    headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json", ...rest.headers },
    ...(revalidate === undefined ? { cache: "no-store" as const } : { next: { revalidate, tags: ["mux"] } }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Mux ${res.status} on ${path}: ${body.slice(0, 200)}`);
  }
  if (res.status === 204) return undefined as T;
  return ((await res.json()) as { data: T }).data;
}

export type MuxPlaybackId = { id: string; policy: "public" | "signed" };
export type MuxLiveStream = {
  id: string;
  status: "active" | "idle" | "disabled";
  stream_key?: string;
  playback_ids?: MuxPlaybackId[];
  recent_asset_ids?: string[];
  active_asset_id?: string;
  audio_only?: boolean;
};
export type MuxAsset = {
  id: string;
  status: "preparing" | "ready" | "errored";
  duration?: number;
  created_at: string;
  live_stream_id?: string;
  passthrough?: string;
  upload_id?: string;
  playback_ids?: MuxPlaybackId[];
  static_renditions?: { status?: string; files?: { name: string; status?: string }[] } | { name?: string; status?: string }[];
};

// ---------- Stored configuration ----------

export type MuxConfig = { liveStreamId: string | null; signingKeyId: string | null; signingKeyPrivate: string | null };
type SettingsRow = Row & { value: string; updated_ms: number };

let memConfig: MuxConfig = { liveStreamId: null, signingKeyId: null, signingKeyPrivate: null };
let cache: { at: number; cfg: MuxConfig } | null = null;

async function storedConfig(fresh = false): Promise<MuxConfig> {
  if (!appwriteEnabled()) return memConfig;
  if (!fresh && cache && Date.now() - cache.at < 30_000) return cache.cfg;
  const row = await getRow<SettingsRow>("app_settings", "mux");
  const cfg = row ? { ...memConfig, ...JSON.parse(row.value) as Partial<MuxConfig> } : memConfig;
  cache = { at: Date.now(), cfg };
  return cfg;
}

export async function getMuxConfig(fresh = false): Promise<MuxConfig> {
  const stored = await storedConfig(fresh);
  return {
    liveStreamId: process.env.MUX_LIVE_STREAM_ID || stored.liveStreamId,
    signingKeyId: process.env.MUX_SIGNING_KEY_ID || stored.signingKeyId,
    signingKeyPrivate: process.env.MUX_SIGNING_KEY_PRIVATE || stored.signingKeyPrivate,
  };
}

async function saveMuxConfig(patch: Partial<MuxConfig>) {
  const next = { ...(await storedConfig(true)), ...patch };
  if (appwriteEnabled()) await upsertRow("app_settings", "mux", { value: JSON.stringify(next), updated_ms: Date.now() });
  else memConfig = next;
  cache = null;
}

// ---------- Signed playback ----------

const b64url = (b: Buffer | string) => Buffer.from(b).toString("base64url");

/**
 * Mux playback token (RS256 JWT). aud "v" covers HLS playback and static
 * renditions (audio.m4a). The app asks for a fresh one well before expiry.
 */
export function signPlayback(playbackId: string, keyId: string, privateKeyB64: string, nowMs = Date.now()): string {
  // Expiry snapped to 3-hour windows (valid 3–6 h), so repeated requests get the
  // same URL and the player doesn't reconnect on every status poll.
  const WINDOW = 3 * 3600;
  const exp = (Math.floor(nowMs / 1000 / WINDOW) + 2) * WINDOW;
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT", kid: keyId }));
  const payload = b64url(JSON.stringify({ sub: playbackId, aud: "v", exp, kid: keyId }));
  const pem = Buffer.from(privateKeyB64, "base64").toString("utf8");
  const sig = createSign("RSA-SHA256").update(`${header}.${payload}`).sign(pem);
  return `${header}.${payload}.${b64url(sig)}`;
}

/** Playable URL for a playback id: signed when the id is signed. */
export async function playbackUrl(p: MuxPlaybackId, file: "m3u8" | "audio.m4a" = "m3u8"): Promise<string | null> {
  const path = file === "m3u8" ? `${p.id}.m3u8` : `${p.id}/audio.m4a`;
  if (p.policy === "public") return `https://stream.mux.com/${path}`;
  const cfg = await getMuxConfig();
  if (!cfg.signingKeyId || !cfg.signingKeyPrivate) return null;
  return `https://stream.mux.com/${path}?token=${signPlayback(p.id, cfg.signingKeyId, cfg.signingKeyPrivate)}`;
}

export const pickPlayback = (ids?: MuxPlaybackId[]) => ids?.find(p => p.policy === "signed") ?? ids?.find(p => p.policy === "public") ?? null;

// ---------- Live stream ----------

export type LiveStatus = {
  configured: boolean;
  status: "active" | "idle" | "disabled" | "unconfigured" | "error";
  src: string | null;
};

/** Current broadcast state of the conference stream, read from Mux (not from the schedule). */
export async function getLiveStatus(): Promise<LiveStatus> {
  if (!muxConfigured()) return { configured: false, status: "unconfigured", src: null };
  try {
    const { liveStreamId } = await getMuxConfig();
    if (!liveStreamId) return { configured: false, status: "unconfigured", src: null };
    const s = await mux<MuxLiveStream>(`/video/v1/live-streams/${liveStreamId}`, { revalidate: 10 });
    const p = pickPlayback(s.playback_ids);
    return { configured: true, status: s.status, src: p && s.status === "active" ? await playbackUrl(p) : null };
  } catch (e) {
    console.error(e);
    return { configured: true, status: "error", src: null };
  }
}

export type OrganiserStream = {
  muxConfigured: boolean;
  liveStreamId: string | null;
  signing: boolean;
  status?: MuxLiveStream["status"];
  streamKey?: string | null;
  rtmpUrl?: string;
  audioOnly?: boolean | null;
};

/** Organiser view of the stream, including the stream key. Never send this to members. */
export async function getLiveStreamForOrganiser(): Promise<OrganiserStream> {
  if (!muxConfigured()) return { muxConfigured: false, liveStreamId: null, signing: false };
  const { liveStreamId, signingKeyId } = await getMuxConfig(true);
  if (!liveStreamId) return { muxConfigured: true, liveStreamId: null, signing: Boolean(signingKeyId) };
  const s = await mux<MuxLiveStream>(`/video/v1/live-streams/${liveStreamId}`);
  return { muxConfigured: true, liveStreamId, signing: Boolean(signingKeyId), status: s.status, streamKey: s.stream_key ?? null, rtmpUrl: RTMP_URL, audioOnly: s.audio_only ?? null };
}

/**
 * One-time setup: create a playback signing key and an audio-only live stream
 * with signed playback, then store both. Safe to call again: it only creates
 * what is missing.
 */
async function ensureSigningKey() {
  const cfg = await getMuxConfig(true);
  if (!cfg.signingKeyId || !cfg.signingKeyPrivate) {
    const key = await mux<{ id: string; private_key: string }>("/system/v1/signing-keys", { method: "POST" });
    await saveMuxConfig({ signingKeyId: key.id, signingKeyPrivate: key.private_key });
  }
}

export async function setUpLiveStream(passthrough = "nba-sbl-conference") {
  await ensureSigningKey();
  const cfg = await getMuxConfig(true);
  if (!cfg.liveStreamId) {
    const s = await mux<MuxLiveStream>("/video/v1/live-streams", {
      method: "POST",
      body: JSON.stringify({
        playback_policy: ["signed"],
        // The audio-only static rendition (audio.m4a) is what Deepgram transcribes.
        new_asset_settings: { playback_policy: ["signed"], static_renditions: [{ resolution: "audio-only" }] },
        audio_only: true,
        reconnect_window: 60,
        passthrough,
      }),
    });
    await saveMuxConfig({ liveStreamId: s.id });
  }
  return getLiveStreamForOrganiser();
}

/** Issue a new stream key (if the old one leaked). The encoder must be updated. */
export async function resetStreamKey() {
  const { liveStreamId } = await getMuxConfig(true);
  if (!liveStreamId) throw new Error("No live stream yet.");
  await mux(`/video/v1/live-streams/${liveStreamId}/reset-stream-key`, { method: "POST" });
  return getLiveStreamForOrganiser();
}

export const getAsset = (id: string) => mux<MuxAsset>(`/video/v1/assets/${encodeURIComponent(id)}`);

/** Recordings Mux made from the conference stream. */
export async function listLiveAssets(): Promise<MuxAsset[]> {
  const { liveStreamId } = await getMuxConfig();
  if (!muxConfigured() || !liveStreamId) return [];
  return mux<MuxAsset[]>(`/video/v1/assets?live_stream_id=${encodeURIComponent(liveStreamId)}&limit=100`);
}

// ---------- Uploaded recordings ----------

/** Passthrough on assets organisers upload: "sbl-session:<session id>". */
export const UPLOAD_TAG = "sbl-session:";
export const sessionFromPassthrough = (p?: string) => p?.startsWith(UPLOAD_TAG) ? p.slice(UPLOAD_TAG.length) || null : null;

export type MuxUpload = { id: string; url?: string; status: "waiting" | "asset_created" | "errored" | "cancelled" | "timed_out"; asset_id?: string; error?: { message?: string } };

/**
 * A one-off upload URL. The organiser's browser sends the file straight to Mux,
 * so large recordings never pass through our server (which caps request bodies).
 * The asset gets members-only playback and the audio.m4a file Deepgram transcribes.
 */
export async function createUpload(sessionId: string, corsOrigin: string): Promise<MuxUpload> {
  await ensureSigningKey();
  return mux<MuxUpload>("/video/v1/uploads", {
    method: "POST",
    body: JSON.stringify({
      cors_origin: corsOrigin,
      timeout: 3600,
      new_asset_settings: {
        playback_policy: ["signed"],
        static_renditions: [{ resolution: "audio-only" }],
        passthrough: UPLOAD_TAG + sessionId,
      },
    }),
  });
}

export const getUpload = (id: string) => mux<MuxUpload>(`/video/v1/uploads/${encodeURIComponent(id)}`);

/** Recent assets uploaded by organisers (for "Check Mux for recordings"). */
export async function listUploadedAssets(): Promise<MuxAsset[]> {
  if (!muxConfigured()) return [];
  const all = await mux<MuxAsset[]>("/video/v1/assets?limit=100");
  return all.filter(a => sessionFromPassthrough(a.passthrough));
}

/** True once Mux has finished the audio.m4a rendition (both static-rendition API shapes). */
export function audioRenditionReady(a: MuxAsset): boolean {
  const s = a.static_renditions;
  if (!s) return false;
  if (Array.isArray(s)) return s.some(f => (f.name ?? "").includes("audio") && f.status === "ready");
  return Boolean(s.files?.some(f => f.name.includes("audio") && f.status === "ready")) || (s.status === "ready" && !s.files);
}

/**
 * Verify a Mux webhook signature. Header format: "t=<unix>,v1=<hex hmac>".
 * HMAC-SHA256 of `${t}.${rawBody}` with the webhook signing secret.
 */
export function verifyMuxSignature(rawBody: string, header: string | null, secret: string, toleranceSec = 300): boolean {
  if (!header) return false;
  const parts = Object.fromEntries(header.split(",").map(p => p.split("=") as [string, string]));
  const t = Number(parts.t);
  if (!t || !parts.v1 || Math.abs(Date.now() / 1000 - t) > toleranceSec) return false;
  const expected = createHmac("sha256", secret).update(`${t}.${rawBody}`).digest("hex");
  const a = Buffer.from(expected, "hex"), b = Buffer.from(parts.v1, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}
