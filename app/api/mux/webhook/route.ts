import { after, NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { getAsset, getMuxConfig, sessionFromPassthrough, verifyMuxSignature } from "@/lib/mux";
import { claimTranscription, getRecordingById, markAudioReady, recordingIdFor, transcribeRecording, upsertFromAsset } from "@/lib/recordings-store";

/**
 * Mux webhook. In the Mux dashboard: Settings → Webhooks → add
 * https://<your-domain>/api/mux/webhook, then put its signing secret in MUX_WEBHOOK_SECRET.
 *
 * - live stream active/idle: refresh cached broadcast state
 * - asset created/ready from our live stream: store the recording, linked to the session on air
 * - asset uploaded by an organiser (passthrough "sbl-session:<id>"): store it, linked to that session
 * - audio rendition ready: transcribe with Deepgram (after replying to Mux)
 */
export const maxDuration = 300;

type MuxEvent = { type?: string; object?: { type?: string; id?: string }; data?: { id?: string; asset_id?: string; live_stream_id?: string; passthrough?: string } };

export async function POST(req: Request) {
  const secret = process.env.MUX_WEBHOOK_SECRET;
  const raw = await req.text();
  if (!secret) return NextResponse.json({ error: "MUX_WEBHOOK_SECRET not set" }, { status: 503 });
  if (!verifyMuxSignature(raw, req.headers.get("mux-signature"), secret)) {
    return NextResponse.json({ error: "invalid signature" }, { status: 401 });
  }
  let e: MuxEvent;
  try { e = JSON.parse(raw); } catch { return NextResponse.json({ error: "bad json" }, { status: 400 }); }
  const type = e.type ?? "";

  try {
    if (type.startsWith("video.live_stream.")) revalidateTag("mux");

    if (type === "video.asset.created" || type === "video.asset.ready" || type === "video.asset.live_stream_completed" || type === "video.asset.errored") {
      const { liveStreamId } = await getMuxConfig();
      const assetId = e.data?.id ?? e.object?.id;
      const ours = (liveStreamId && e.data?.live_stream_id === liveStreamId) || sessionFromPassthrough(e.data?.passthrough);
      if (assetId && ours) {
        await upsertFromAsset(await getAsset(assetId));
        revalidateTag("mux");
      }
    }

    // Audio file finished: both the old (plural) and new (per-rendition) event names.
    if (type === "video.asset.static_renditions.ready" || type === "video.asset.static_rendition.ready") {
      const assetId = e.data?.asset_id ?? (e.object?.type === "asset" ? e.object.id : e.data?.id);
      if (assetId) {
        await markAudioReady(assetId);
        const id = recordingIdFor(assetId);
        const rec = await getRecordingById(id);
        if (rec && (rec.transcriptStatus === "none" || rec.transcriptStatus === "failed") && await claimTranscription(id)) after(() => transcribeRecording(id));
      }
    }
  } catch (err) {
    console.error("[mux webhook]", type, err);
    return NextResponse.json({ error: "processing failed" }, { status: 500 }); // Mux retries
  }
  return NextResponse.json({ ok: true });
}
