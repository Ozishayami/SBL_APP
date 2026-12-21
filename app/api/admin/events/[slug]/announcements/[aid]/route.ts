import { NextResponse } from "next/server";
import { isOrganiser } from "@/lib/admin";
import { editAnnouncement } from "@/lib/programme-store";
import { safe } from "@/lib/interact/http";

type Ctx = { params: Promise<{ slug: string; aid: string }> };
const deny = () => NextResponse.json({ error: "Organisers only." }, { status: 403 });
const reply = (r: { ok: true } | { ok: false; error: string }) => r.ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: r.error }, { status: r.error.startsWith("No such") ? 404 : 400 });

/** { pinned: boolean } */
export const PATCH = safe(async (req: Request, { params }: Ctx) => {
  if (!(await isOrganiser(req))) return deny();
  const { slug, aid } = await params;
  const { pinned } = await req.json().catch(() => ({})) as { pinned?: unknown };
  return reply(await editAnnouncement(slug, aid, { pinned: pinned === true }));
});

export const DELETE = safe(async (req: Request, { params }: Ctx) => {
  if (!(await isOrganiser(req))) return deny();
  const { slug, aid } = await params;
  return reply(await editAnnouncement(slug, aid, { remove: true }));
});
