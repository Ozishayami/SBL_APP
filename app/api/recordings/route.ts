import { NextResponse } from "next/server";
import { hlsUrl, listLiveRecordings } from "@/lib/mux";

export const dynamic = "force-dynamic";

/**
 * Recordings Mux created from the conference stream.
 * NOTE: public playback for now. Attendee-only access (signed playback) arrives in WP05.
 */
export async function GET() {
  const assets = await listLiveRecordings();
  const items = assets.map(a => {
    const pid = a.playback_ids?.find(p => p.policy === "public")?.id ?? null;
    return { id: a.id, status: a.status, durationSec: a.duration ?? 0, createdAt: a.created_at, src: pid ? hlsUrl(pid) : null };
  });
  return NextResponse.json({ items }, { headers: { "Cache-Control": "no-store" } });
}
