import { NextResponse } from "next/server";
import { isOrganiser } from "@/lib/admin";
import { saveGuest } from "@/lib/programme-store";
import { safe } from "@/lib/interact/http";

type Ctx = { params: Promise<{ slug: string }> };

/** Staff: add or edit an event-only speaker. Body: { id?, name, title, organization, bio, linkedin, photo, sessionId?, role? } */
export const POST = safe(async (req: Request, { params }: Ctx) => {
  if (!(await isOrganiser(req))) return NextResponse.json({ error: "Organisers only." }, { status: 403 });
  const r = await saveGuest((await params).slug, await req.json().catch(() => ({})));
  return r.ok ? NextResponse.json({ guest: r.value }) : NextResponse.json({ error: r.error }, { status: 400 });
});
