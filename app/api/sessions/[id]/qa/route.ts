import { NextResponse } from "next/server";
import { getSession } from "@/lib/data";
import { loadProgramme } from "@/lib/programme-store";
import { isOrganiser } from "@/lib/admin";
import { attendeeView, organiserView } from "@/lib/interact/qa";
import { deviceId, interactPersistent, qaAsk, readBoard } from "@/lib/interact/store";
import { safe } from "@/lib/interact/http";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };
const noStore = { headers: { "Cache-Control": "no-store" } };

/** Attendees get their view; organisers asking for ?view=organiser get everything. */
export const GET = safe(async (req: Request, { params }: Ctx) => {
  await loadProgramme();
  const { id } = await params;
  if (!getSession(id)) return NextResponse.json({ error: "unknown session" }, { status: 404 });
  const wantsOrganiser = new URL(req.url).searchParams.get("view") === "organiser";
  if (wantsOrganiser && !(await isOrganiser(req))) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  if (wantsOrganiser) return NextResponse.json({ ...organiserView(await readBoard(id)), persistent: interactPersistent() }, noStore);
  const dev = deviceId(req);
  if (!dev) return NextResponse.json({ error: "missing device id" }, { status: 400 });
  return NextResponse.json({ ...attendeeView(await readBoard(id), dev), persistent: interactPersistent() }, noStore);
});

export const POST = safe(async (req: Request, { params }: Ctx) => {
  await loadProgramme();
  const { id } = await params;
  if (!getSession(id)) return NextResponse.json({ error: "unknown session" }, { status: 404 });
  const dev = deviceId(req);
  if (!dev) return NextResponse.json({ error: "missing device id" }, { status: 400 });
  const body = await req.json().catch(() => ({})) as { text?: unknown; name?: unknown };
  const r = await qaAsk(id, { text: body.text, name: body.name, deviceId: dev });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ id: r.question.id, status: r.question.status }, { status: 201 });
});
