import { NextResponse } from "next/server";
import { isOrganiser } from "@/lib/admin";
import { getSession } from "@/lib/data";
import { qaSetSettings } from "@/lib/interact/store";
import { safe } from "@/lib/interact/http";

type Ctx = { params: Promise<{ id: string }> };

/** Organiser: { moderated?: boolean, open?: boolean } */
export const PUT = safe(async (req: Request, { params }: Ctx) => {
  if (!isOrganiser(req)) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  const { id } = await params;
  if (!getSession(id)) return NextResponse.json({ error: "unknown session" }, { status: 404 });
  const body = await req.json().catch(() => ({})) as { moderated?: unknown; open?: unknown };
  const patch: { moderated?: boolean; open?: boolean } = {};
  if (typeof body.moderated === "boolean") patch.moderated = body.moderated;
  if (typeof body.open === "boolean") patch.open = body.open;
  return NextResponse.json({ settings: await qaSetSettings(id, patch) });
});
