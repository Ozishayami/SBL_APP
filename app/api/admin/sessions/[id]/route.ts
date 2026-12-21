import { NextResponse } from "next/server";
import { isOrganiser } from "@/lib/admin";
import { deleteSession, getRealSession, setSessionStatus, updateSession } from "@/lib/programme-store";
import { safe } from "@/lib/interact/http";

type Ctx = { params: Promise<{ id: string }> };
const deny = () => NextResponse.json({ error: "Organisers only." }, { status: 403 });

export const PUT = safe(async (req: Request, { params }: Ctx) => {
  if (!(await isOrganiser(req))) return deny();
  const { id } = await params;
  const r = await updateSession(id, await req.json().catch(() => ({})));
  return r.ok ? NextResponse.json({ session: r.value }) : NextResponse.json({ error: r.error }, { status: r.error.startsWith("No such") ? 404 : 400 });
});

export const DELETE = safe(async (req: Request, { params }: Ctx) => {
  if (!(await isOrganiser(req))) return deny();
  const { id } = await params;
  if (!(await getRealSession(id))) return NextResponse.json({ error: "No such session." }, { status: 404 });
  await deleteSession(id);
  return NextResponse.json({ ok: true });
});

/** Quick status change: { status: "upcoming" | "live" | "ended" }. */
export const PATCH = safe(async (req: Request, { params }: Ctx) => {
  if (!(await isOrganiser(req))) return deny();
  const { id } = await params;
  const { status } = await req.json().catch(() => ({})) as { status?: unknown };
  const r = await setSessionStatus(id, status);
  return r.ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: r.error }, { status: r.error.startsWith("No such") ? 404 : 400 });
});
