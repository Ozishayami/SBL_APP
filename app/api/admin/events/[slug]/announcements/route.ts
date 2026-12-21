import { NextResponse } from "next/server";
import { isOrganiser } from "@/lib/admin";
import { addAnnouncement } from "@/lib/programme-store";
import { safe } from "@/lib/interact/http";

type Ctx = { params: Promise<{ slug: string }> };

/** Post an announcement: { title, body?, url?, pinned? }. Members see it on Home and in Notifications. */
export const POST = safe(async (req: Request, { params }: Ctx) => {
  if (!(await isOrganiser(req))) return NextResponse.json({ error: "Organisers only." }, { status: 403 });
  const r = await addAnnouncement((await params).slug, await req.json().catch(() => ({})));
  return r.ok ? NextResponse.json({ announcement: r.value }) : NextResponse.json({ error: r.error }, { status: r.error.startsWith("No such") ? 404 : 400 });
});
