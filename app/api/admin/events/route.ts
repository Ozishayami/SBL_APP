import { NextResponse } from "next/server";
import { isOrganiser } from "@/lib/admin";
import { createEvent } from "@/lib/programme-store";
import { safe } from "@/lib/interact/http";

/** Organisers: create an event. Body: title, shortTitle, kind, dateLabel, days[{label,date}], venue, description, status. */
export const POST = safe(async (req: Request) => {
  if (!(await isOrganiser(req))) return NextResponse.json({ error: "Organisers only." }, { status: 403 });
  const r = await createEvent(await req.json().catch(() => ({})));
  return r.ok ? NextResponse.json({ event: r.value }) : NextResponse.json({ error: r.error }, { status: 400 });
});
