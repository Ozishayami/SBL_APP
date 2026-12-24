import { NextResponse } from "next/server";
import { sessionFrom } from "@/lib/auth/session";
import { getMember, invalidContact, updateMember, type Profile } from "@/lib/auth/members";
import { safe } from "@/lib/interact/http";
import { invalidateProgramme } from "@/lib/programme-store";

export const dynamic = "force-dynamic";
const noStore = { "Cache-Control": "no-store" };

/** The signed-in member's own profile (onboarding and Edit profile). */
export const GET = safe(async (req: Request) => {
  const s = await sessionFrom(req);
  if (!s) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: noStore });
  const m = await getMember(s.uid);
  if (!m) return NextResponse.json({ error: "Account not found." }, { status: 404, headers: noStore });
  return NextResponse.json({ id: m.id, name: m.name, username: m.username, profile: m.profile }, { headers: noStore });
});

/** Body: { name?, profile?, complete? }. Only the member's own name and profile; never role or password. */
export const PUT = safe(async (req: Request) => {
  const s = await sessionFrom(req);
  if (!s) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: noStore });
  const body = await req.json().catch(() => null) as { name?: unknown; profile?: unknown; complete?: unknown } | null;
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid request." }, { status: 400, headers: noStore });
  const raw = (body.profile && typeof body.profile === "object" ? body.profile : {}) as Record<string, unknown>;
  const bad = invalidContact(raw);
  if (bad) return NextResponse.json({ error: bad }, { status: 400, headers: noStore });
  const { completedMs: _ignored, photo: _photo, following: _f, followSince: _fs, noticesSeenMs: _n, callNumber: _c, ...rest } = raw; // the picture, follows, notices and call number have their own routes
  const profile: Profile = { ...(rest as Profile) };
  // Empty strings clear a field; keys left out keep their stored value.
  for (const k of Object.keys(rest)) if (rest[k] === "" || rest[k] === null) (profile as Record<string, unknown>)[k] = undefined;
  if (body.complete === true) {
    const current = await getMember(s.uid);
    const merged = { ...current?.profile, ...profile };
    if (!merged.title?.trim() || !merged.organization?.trim()) return NextResponse.json({ error: "Add your title and firm or organisation." }, { status: 400, headers: noStore });
    profile.completedMs = current?.profile.completedMs ?? Date.now();
  }
  const r = await updateMember(s.uid, { name: typeof body.name === "string" ? body.name : undefined, profile });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status, headers: noStore });
  invalidateProgramme(); // speaker cards use the name, title and firm
  return NextResponse.json({ id: r.member.id, name: r.member.name, username: r.member.username, profile: r.member.profile }, { headers: noStore });
});
