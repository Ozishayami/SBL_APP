import { NextResponse } from "next/server";
import { canPresent } from "@/lib/admin";
import { getSession } from "@/lib/data";
import { loadProgramme, storePage } from "@/lib/programme-store";
import { safe } from "@/lib/interact/http";

type Ctx = { params: Promise<{ id: string }> };
const TYPES = ["image/webp", "image/jpeg", "image/png"];
const MAX = 4 * 1024 * 1024; // under Vercel's 4.5 MB request limit

/**
 * Upload one slide page image (the browser renders each PDF page to an image).
 * Body: raw image bytes. Returns { f } to include in the deck PUT.
 */
export const POST = safe(async (req: Request, { params }: Ctx) => {
  await loadProgramme();
  const { id } = await params;
  const session = getSession(id);
  if (!session) return NextResponse.json({ error: "Unknown session." }, { status: 404 });
  if (!(await canPresent(req, session.speakerIds))) return NextResponse.json({ error: "Only this session's speakers and organisers." }, { status: 403 });
  const type = (req.headers.get("content-type") ?? "").split(";")[0].trim();
  if (!TYPES.includes(type)) return NextResponse.json({ error: "Pages must be WebP, JPEG or PNG images." }, { status: 415 });
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (!bytes.length || bytes.length > MAX) return NextResponse.json({ error: "Page image too large." }, { status: 413 });
  return NextResponse.json({ f: await storePage(bytes, type) });
});
