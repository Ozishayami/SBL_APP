import { NextResponse } from "next/server";
import { canPresent } from "@/lib/admin";
import { getDisplay, setDisplay, type DisplayMode } from "@/lib/display-store";
import { getSession } from "@/lib/data";
import { loadProgramme } from "@/lib/programme-store";
import { safe } from "@/lib/interact/http";

type Ctx = { params: Promise<{ id: string }> };
const noStore = { headers: { "Cache-Control": "no-store" } };

/** Current venue-screen state (members' phones follow the slide). */
export const GET = safe(async (_req: Request, { params }: Ctx) => {
  await loadProgramme();
  const { id } = await params;
  if (!getSession(id)) return NextResponse.json({ error: "Unknown session." }, { status: 404 });
  return NextResponse.json(await getDisplay(id), noStore);
});

/** Organisers and the session's speakers: { mode?, slide? } */
export const PUT = safe(async (req: Request, { params }: Ctx) => {
  await loadProgramme();
  const { id } = await params;
  const session = getSession(id);
  if (!session) return NextResponse.json({ error: "Unknown session." }, { status: 404 });
  if (!(await canPresent(req, session.speakerIds))) return NextResponse.json({ error: "Only this session's speakers and organisers can control the screen." }, { status: 403 });
  const b = await req.json().catch(() => ({})) as { mode?: DisplayMode; slide?: number };
  return NextResponse.json(await setDisplay(id, { mode: b.mode, slide: typeof b.slide === "number" ? b.slide : undefined }, session.slides.length), noStore);
});
