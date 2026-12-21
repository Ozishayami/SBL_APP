import { NextResponse } from "next/server";
import { isOrganiser } from "@/lib/admin";
import { createSession } from "@/lib/programme-store";
import { safe } from "@/lib/interact/http";

/** Organisers: create a session in an event. speakerIds are member ids; speakerRoles maps id → label. */
export const POST = safe(async (req: Request) => {
  if (!(await isOrganiser(req))) return NextResponse.json({ error: "Organisers only." }, { status: 403 });
  const r = await createSession(await req.json().catch(() => ({})));
  return r.ok ? NextResponse.json({ session: r.value }) : NextResponse.json({ error: r.error }, { status: 400 });
});
