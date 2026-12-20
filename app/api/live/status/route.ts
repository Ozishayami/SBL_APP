import { NextResponse } from "next/server";
import { getLiveStatus, hlsUrl } from "@/lib/mux";

export const dynamic = "force-dynamic";

/** Broadcast state for the app: is the venue encoder actually sending to Mux right now? */
export async function GET() {
  const s = await getLiveStatus();
  return NextResponse.json({ ...s, src: s.playbackId ? hlsUrl(s.playbackId) : null }, { headers: { "Cache-Control": "no-store" } });
}
