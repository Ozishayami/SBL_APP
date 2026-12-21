import "server-only";
import { NextResponse } from "next/server";
import { getMember, updateMember } from "@/lib/auth/members";
import { deleteStoredFile, invalidateProgramme, storePage } from "@/lib/programme-store";

const TYPES = ["image/webp", "image/jpeg", "image/png"];
export const MAX_IMAGE = 2 * 1024 * 1024; // browsers shrink pictures first; banners are the largest

/** Read and store an uploaded image from a raw request body. */
export async function storeUpload(req: Request): Promise<{ f: string } | NextResponse> {
  const type = (req.headers.get("content-type") ?? "").split(";")[0].trim();
  if (!TYPES.includes(type)) return NextResponse.json({ error: "Use a JPEG, PNG or WebP image." }, { status: 415 });
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (!bytes.length || bytes.length > MAX_IMAGE) return NextResponse.json({ error: "Image too large." }, { status: 413 });
  try {
    return { f: await storePage(bytes, type) };
  } catch (e) {
    console.error("image upload", e);
    return NextResponse.json({ error: "Could not store the image. The storage key may lack file write access." }, { status: 502 });
  }
}

/** Replace (upload) or remove (null) a member's profile picture. */
export async function setMemberPhoto(uid: string, req: Request | null) {
  const m = await getMember(uid);
  if (!m) return NextResponse.json({ error: "Account not found." }, { status: 404 });
  let f: string | undefined;
  if (req) { const up = await storeUpload(req); if (up instanceof NextResponse) return up; f = up.f; }
  const r = await updateMember(uid, { profile: { photo: f } });
  if (!r.ok) { await deleteStoredFile(f); return NextResponse.json({ error: r.error }, { status: r.status }); }
  if (m.profile.photo && m.profile.photo !== f) await deleteStoredFile(m.profile.photo);
  invalidateProgramme();
  return NextResponse.json({ photo: f ? `/api/slides/${f}` : null });
}
