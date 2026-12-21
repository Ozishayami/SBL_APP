import { NextResponse } from "next/server";
import { sessionFrom } from "@/lib/auth/session";
import { getMember } from "@/lib/auth/members";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const s = await sessionFrom(req);
  if (!s) return NextResponse.json({ user: null }, { status: 401, headers: { "Cache-Control": "no-store" } });
  const m = await getMember(s.uid).catch(() => null); // fresh name and onboarding state
  return NextResponse.json({ user: {
    id: s.uid, username: s.u, name: m?.name ?? s.n, role: s.r,
    onboarded: m ? Boolean(m.profile.completedMs) : undefined, // undefined: couldn't check, so don't gate
    title: m?.profile.title, organization: m?.profile.organization,
    photo: m?.profile.photo ? `/api/slides/${m.profile.photo}` : undefined,
  } }, { headers: { "Cache-Control": "no-store" } });
}
