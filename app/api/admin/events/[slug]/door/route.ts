import { NextResponse } from "next/server";
import { isOrganiser } from "@/lib/admin";
import { doorToken, joinSettings } from "@/lib/attendance-store";
import { safe } from "@/lib/interact/http";

export const dynamic = "force-dynamic";

/** The code and the current token for the entrance screen's changing QR. */
export const GET = safe(async (req: Request, { params }: { params: Promise<{ slug: string }> }) => {
  if (!(await isOrganiser(req))) return NextResponse.json({ error: "Organisers only." }, { status: 403 });
  const { slug } = await params, s = await joinSettings(slug);
  if (!s) return NextResponse.json({ error: "Set up joining for this event first." }, { status: 404 });
  return NextResponse.json({ code: s.code, door: await doorToken(slug, s.code), open: s.open }, { headers: { "Cache-Control": "no-store" } });
});
