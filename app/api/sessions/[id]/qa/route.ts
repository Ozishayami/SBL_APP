import { NextResponse } from "next/server";
import { getSession } from "@/lib/data";
import { isOrganiser } from "@/lib/admin";
import { ask, attendeeView, organiserView } from "@/lib/interact/qa";
import { board, deviceId, interactPersistent } from "@/lib/interact/store";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };
const noStore = { headers: { "Cache-Control": "no-store" } };

/** Attendees get their view; organisers (Bearer ADMIN_TOKEN) get everything. */
export async function GET(req: Request, { params }: Ctx) {
  const { id } = await params;
  if (!getSession(id)) return NextResponse.json({ error: "unknown session" }, { status: 404 });
  if (isOrganiser(req)) return NextResponse.json({ ...organiserView(board(id)), persistent: interactPersistent() }, noStore);
  const dev = deviceId(req);
  if (!dev) return NextResponse.json({ error: "missing device id" }, { status: 400 });
  return NextResponse.json({ ...attendeeView(board(id), dev), persistent: interactPersistent() }, noStore);
}

export async function POST(req: Request, { params }: Ctx) {
  const { id } = await params;
  if (!getSession(id)) return NextResponse.json({ error: "unknown session" }, { status: 404 });
  const dev = deviceId(req);
  if (!dev) return NextResponse.json({ error: "missing device id" }, { status: 400 });
  const body = await req.json().catch(() => ({})) as { text?: unknown; name?: unknown };
  const r = ask(board(id), { sessionId: id, text: body.text, name: body.name, deviceId: dev });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ id: r.question.id, status: r.question.status }, { status: 201 });
}
