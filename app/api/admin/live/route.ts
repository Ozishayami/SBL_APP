import { NextResponse } from "next/server";
import { isOrganiser } from "@/lib/admin";
import { getLiveStreamForOrganiser, muxConfigured, resetStreamKey, setUpLiveStream } from "@/lib/mux";
import { getOnAir, setOnAir } from "@/lib/recordings-store";
import { getSession } from "@/lib/data";
import { loadProgramme } from "@/lib/programme-store";
import { safe } from "@/lib/interact/http";

const noStore = { headers: { "Cache-Control": "no-store" } };
const deny = () => NextResponse.json({ error: "Organisers only." }, { status: 403 });

/** Organiser view of the live stream, including the stream key. */
export const GET = safe(async (req: Request) => {
  await loadProgramme();
  if (!(await isOrganiser(req))) return deny();
  const [stream, onAir] = await Promise.all([getLiveStreamForOrganiser(), getOnAir()]);
  return NextResponse.json({ stream, onAir }, noStore);
});

/** { action: "setup" | "resetKey" } or { action: "onAir", sessionId: string | null } */
export const POST = safe(async (req: Request) => {
  await loadProgramme();
  if (!(await isOrganiser(req))) return deny();
  const b = await req.json().catch(() => ({})) as { action?: string; sessionId?: unknown };
  if (b.action === "onAir") {
    const id = typeof b.sessionId === "string" && getSession(b.sessionId) ? b.sessionId : null;
    if (b.sessionId && !id) return NextResponse.json({ error: "Unknown session." }, { status: 400 });
    return NextResponse.json({ onAir: await setOnAir(id) }, noStore);
  }
  if (!muxConfigured()) return NextResponse.json({ error: "MUX_TOKEN_ID and MUX_TOKEN_SECRET are not set on the server." }, { status: 503 });
  if (b.action === "setup") return NextResponse.json({ stream: await setUpLiveStream() }, noStore);
  if (b.action === "resetKey") return NextResponse.json({ stream: await resetStreamKey() }, noStore);
  return NextResponse.json({ error: "Unknown action." }, { status: 400 });
});
