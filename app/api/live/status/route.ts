import { NextResponse } from "next/server";
import { getLiveStatus } from "@/lib/mux";
import { getOnAir } from "@/lib/recordings-store";

export const dynamic = "force-dynamic";

/**
 * Broadcast state for signed-in members: is the venue encoder sending to Mux,
 * which session is on air, and a signed (members-only, short-lived) stream URL.
 */
export async function GET() {
  const [s, onAir] = await Promise.all([getLiveStatus(), getOnAir().catch(() => ({ sessionId: null, since: 0 }))]);
  return NextResponse.json({ ...s, onAirSessionId: onAir.sessionId }, { headers: { "Cache-Control": "no-store" } });
}
