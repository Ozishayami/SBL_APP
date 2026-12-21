import { NextResponse } from "next/server";
import { isOrganiser } from "@/lib/admin";
import { storePage } from "@/lib/programme-store";
import { safe } from "@/lib/interact/http";

const TYPES = ["image/webp", "image/jpeg", "image/png"];
const MAX = 1024 * 1024; // the browser shrinks headshots to ~400 px first

/** Staff: store a speaker headshot (raw image bytes). Returns { f } to save on the speaker. */
export const POST = safe(async (req: Request) => {
  if (!(await isOrganiser(req))) return NextResponse.json({ error: "Organisers only." }, { status: 403 });
  const type = (req.headers.get("content-type") ?? "").split(";")[0].trim();
  if (!TYPES.includes(type)) return NextResponse.json({ error: "Use a JPEG, PNG or WebP photo." }, { status: 415 });
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (!bytes.length || bytes.length > MAX) return NextResponse.json({ error: "Photo too large." }, { status: 413 });
  try {
    return NextResponse.json({ f: await storePage(bytes, type) });
  } catch (e) {
    console.error("photo upload", e);
    return NextResponse.json({ error: "Could not store the photo. The storage key may lack file write access." }, { status: 502 });
  }
});
