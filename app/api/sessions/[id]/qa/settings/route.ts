import { NextResponse } from "next/server";
import { isOrganiser } from "@/lib/admin";
import { board } from "@/lib/interact/store";

type Ctx = { params: Promise<{ id: string }> };

/** Organiser: { moderated?: boolean, open?: boolean } */
export async function PUT(req: Request, { params }: Ctx) {
  if (!isOrganiser(req)) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  const { id } = await params;
  const body = await req.json().catch(() => ({})) as { moderated?: unknown; open?: unknown };
  const b = board(id);
  if (typeof body.moderated === "boolean") b.settings.moderated = body.moderated;
  if (typeof body.open === "boolean") b.settings.open = body.open;
  return NextResponse.json({ settings: b.settings });
}
