import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Minimal server-side Mux client (no SDK dependency).
 *
 * Env (server only — never prefix with NEXT_PUBLIC_):
 *   MUX_TOKEN_ID / MUX_TOKEN_SECRET  Mux access token with Mux Video read+write
 *   MUX_LIVE_STREAM_ID               the conference live stream (created once by an organiser)
 *   MUX_WEBHOOK_SECRET               signing secret of the Mux webhook endpoint
 */

const API = "https://api.mux.com/video/v1";

export const muxConfigured = () => Boolean(process.env.MUX_TOKEN_ID && process.env.MUX_TOKEN_SECRET);

async function mux<T>(path: string, init: RequestInit & { revalidate?: number } = {}): Promise<T> {
  const auth = Buffer.from(`${process.env.MUX_TOKEN_ID}:${process.env.MUX_TOKEN_SECRET}`).toString("base64");
  const { revalidate, ...rest } = init;
  const res = await fetch(`${API}${path}`, {
    ...rest,
    headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json", ...rest.headers },
    next: revalidate === undefined ? undefined : { revalidate, tags: ["mux"] },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Mux ${res.status} on ${path}: ${body.slice(0, 200)}`);
  }
  return ((await res.json()) as { data: T }).data;
}

export type MuxPlaybackId = { id: string; policy: "public" | "signed" };
export type MuxLiveStream = {
  id: string;
  status: "active" | "idle" | "disabled";
  playback_ids?: MuxPlaybackId[];
  recent_asset_ids?: string[];
  active_asset_id?: string;
};
export type MuxAsset = {
  id: string;
  status: "preparing" | "ready" | "errored";
  duration?: number;
  created_at: string;
  live_stream_id?: string;
  playback_ids?: MuxPlaybackId[];
  passthrough?: string;
};

export type LiveStatus = {
  configured: boolean;
  status: "active" | "idle" | "disabled" | "unconfigured" | "error";
  playbackId: string | null;
};

/** Current broadcast state of the conference stream, read from Mux (not from the schedule). */
export async function getLiveStatus(): Promise<LiveStatus> {
  const id = process.env.MUX_LIVE_STREAM_ID;
  if (!muxConfigured() || !id) return { configured: false, status: "unconfigured", playbackId: null };
  try {
    const s = await mux<MuxLiveStream>(`/live-streams/${id}`, { revalidate: 10 });
    const pid = s.playback_ids?.find(p => p.policy === "public")?.id ?? null;
    return { configured: true, status: s.status, playbackId: pid };
  } catch (e) {
    console.error(e);
    return { configured: true, status: "error", playbackId: null };
  }
}

/** Recordings Mux made from the conference stream. */
export async function listLiveRecordings(): Promise<MuxAsset[]> {
  const id = process.env.MUX_LIVE_STREAM_ID;
  if (!muxConfigured() || !id) return [];
  try {
    return await mux<MuxAsset[]>(`/assets?live_stream_id=${encodeURIComponent(id)}&limit=50`, { revalidate: 30 });
  } catch (e) {
    console.error(e);
    return [];
  }
}

/** Create the conference live stream. Run once by an organiser (see scripts/create-live-stream.mjs). */
export async function createLiveStream(passthrough: string) {
  return mux<MuxLiveStream & { stream_key: string }>("/live-streams", {
    method: "POST",
    body: JSON.stringify({
      playback_policy: ["public"],
      // audio.m4a rendition lets Deepgram fetch the recording for its transcript.
      new_asset_settings: { playback_policy: ["public"], static_renditions: [{ resolution: "audio-only" }] },
      audio_only: true,
      reconnect_window: 60,
      passthrough,
    }),
  });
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

export const hlsUrl = (playbackId: string) => `https://stream.mux.com/${playbackId}.m3u8`;

/** Audio file of a recording, once Mux has generated the audio-only rendition. */
export const audioRenditionUrl = (playbackId: string) => `https://stream.mux.com/${playbackId}/audio.m4a`;
