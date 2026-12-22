import { NextResponse } from "next/server";
import { isOrganiser } from "@/lib/admin";
import { deleteBody, saveBody } from "@/lib/programme-store";
import { safe } from "@/lib/interact/http";

type Ctx = { params: Promise<{ id: string }> };
const deny = () => NextResponse.json({ error: "Organisers only." }, { status: 403 });

export const PUT = safe(async (req: Request, { params }: Ctx) => {
  if (!(await isOrganiser(req))) return deny();
  const r = await saveBody((await params).id, await req.json().catch(() => ({})));
  return r.ok ? NextResponse.json({ body: r.value }) : NextResponse.json({ error: r.error }, { status: 400 });
});

/** Only a body without events can be deleted. */
export const DELETE = safe(async (req: Request, { params }: Ctx) => {
  if (!(await isOrganiser(req))) return deny();
  const r = await deleteBody((await params).id);
  return r.ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: r.error }, { status: 400 });
});
