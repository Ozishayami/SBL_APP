import { NextResponse } from "next/server";
import { isOrganiser } from "@/lib/admin";
import { deleteEvent, updateEvent } from "@/lib/programme-store";
import { safe } from "@/lib/interact/http";

type Ctx = { params: Promise<{ slug: string }> };
const deny = () => NextResponse.json({ error: "Organisers only." }, { status: 403 });

export const PUT = safe(async (req: Request, { params }: Ctx) => {
  if (!(await isOrganiser(req))) return deny();
  const { slug } = await params;
  const r = await updateEvent(slug, await req.json().catch(() => ({})));
  return r.ok ? NextResponse.json({ event: r.value }) : NextResponse.json({ error: r.error }, { status: 400 });
});

/** Deletes the event, its sessions and their slides. */
export const DELETE = safe(async (req: Request, { params }: Ctx) => {
  if (!(await isOrganiser(req))) return deny();
  await deleteEvent((await params).slug);
  return NextResponse.json({ ok: true });
});
