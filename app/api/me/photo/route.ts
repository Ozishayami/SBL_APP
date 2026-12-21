import { NextResponse } from "next/server";
import { sessionFrom } from "@/lib/auth/session";
import { setMemberPhoto } from "@/lib/photo-route";
import { safe } from "@/lib/interact/http";

export const dynamic = "force-dynamic";
const signin = () => NextResponse.json({ error: "Sign in first." }, { status: 401 });

/** The signed-in member's own profile picture. Body: raw image bytes (the browser crops and shrinks it). */
export const POST = safe(async (req: Request) => {
  const s = await sessionFrom(req);
  return s ? setMemberPhoto(s.uid, req) : signin();
});

export const DELETE = safe(async (req: Request) => {
  const s = await sessionFrom(req);
  return s ? setMemberPhoto(s.uid, null) : signin();
});
