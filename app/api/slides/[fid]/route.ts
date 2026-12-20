import { NextResponse } from "next/server";
import { readPage, validFileId } from "@/lib/programme-store";
import { safe } from "@/lib/interact/http";

type Ctx = { params: Promise<{ fid: string }> };

/** A slide page image, for signed-in members only (enforced by middleware). Images never change. */
export const GET = safe(async (_req: Request, { params }: Ctx) => {
  const { fid } = await params;
  if (!validFileId(fid)) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const page = await readPage(fid);
  if (!page) return NextResponse.json({ error: "Not found." }, { status: 404 });
  return new Response(page.body, { headers: { "Content-Type": page.type, "Cache-Control": "private, max-age=31536000, immutable" } });
});
