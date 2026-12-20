import { NextResponse } from "next/server";
import { isOrganiser } from "@/lib/admin";
import { getSession } from "@/lib/data";
import { loadProgramme } from "@/lib/programme-store";
import { qaSetSettings } from "@/lib/interact/store";
import { safe } from "@/lib/interact/http";

type Ctx = { params: Promise<{ id: string }> };

/** Organiser: { open: boolean } — accepting questions or not. */
export const PUT = safe(async (req: Request, { params }: Ctx) => {
  await loadProgramme();
  if (!(await isOrganiser(req))) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  const { id } = await params;
  if (!getSession(id)) return NextResponse.json({ error: "unknown session" }, { status: 404 });
  const body = await req.json().catch(() => ({})) as { open?: unknown };
  const patch: { open?: boolean } = {};
  if (typeof body.open === "boolean") patch.open = body.open;
  return NextResponse.json({ settings: await qaSetSettings(id, patch) });
});
