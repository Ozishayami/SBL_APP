import { NextResponse } from "next/server";
import { isOrganiser } from "@/lib/admin";
import { deleteGuest } from "@/lib/programme-store";
import { safe } from "@/lib/interact/http";

type Ctx = { params: Promise<{ slug: string; gid: string }> };

/** Staff: remove an event-only speaker from the event and its sessions. */
export const DELETE = safe(async (req: Request, { params }: Ctx) => {
  if (!(await isOrganiser(req))) return NextResponse.json({ error: "Organisers only." }, { status: 403 });
  const { slug, gid } = await params;
  const r = await deleteGuest(slug, gid);
  return r.ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: r.error }, { status: 400 });
});
