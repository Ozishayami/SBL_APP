import { NextResponse } from "next/server";
import { isOrganiser } from "@/lib/admin";
import { saveBody } from "@/lib/programme-store";
import { safe } from "@/lib/interact/http";

/** Organisers: create an NBA body. Body: name, short, about, image, directors[{name, role, photo}]. */
export const POST = safe(async (req: Request) => {
  if (!(await isOrganiser(req))) return NextResponse.json({ error: "Organisers only." }, { status: 403 });
  const r = await saveBody(null, await req.json().catch(() => ({})));
  return r.ok ? NextResponse.json({ body: r.value }) : NextResponse.json({ error: r.error }, { status: 400 });
});
