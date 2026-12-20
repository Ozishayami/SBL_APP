import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { verifyMuxSignature } from "@/lib/mux";

/**
 * Mux webhook endpoint. In the Mux dashboard: Settings → Webhooks → add
 * https://<your-domain>/api/mux/webhook, then put its signing secret in MUX_WEBHOOK_SECRET.
 *
 * Handled now: live stream started/stopped and recording ready → refresh cached Mux data.
 * Persisting recording metadata to Supabase comes with the database work package.
 */
const RELEVANT = new Set([
  "video.live_stream.active",
  "video.live_stream.idle",
  "video.live_stream.disconnected",
  "video.asset.live_stream_completed",
  "video.asset.ready",
  "video.asset.errored",
]);

export async function POST(req: Request) {
  const secret = process.env.MUX_WEBHOOK_SECRET;
  const raw = await req.text();
  if (!secret) return NextResponse.json({ error: "MUX_WEBHOOK_SECRET not set" }, { status: 503 });
  if (!verifyMuxSignature(raw, req.headers.get("mux-signature"), secret)) {
    return NextResponse.json({ error: "invalid signature" }, { status: 401 });
  }
  let event: { type?: string; object?: { id?: string } };
  try { event = JSON.parse(raw); } catch { return NextResponse.json({ error: "bad json" }, { status: 400 }); }
  if (event.type && RELEVANT.has(event.type)) {
    revalidateTag("mux");
    console.info(`[mux] ${event.type} ${event.object?.id ?? ""}`);
  }
  return NextResponse.json({ ok: true });
}
