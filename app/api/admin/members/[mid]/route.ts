import { NextResponse } from "next/server";
import { currentSession, isOrganiser } from "@/lib/admin";
import { countOrganisers, deleteMember, generatePassword, getMember, invalidContact, updateMember, type MemberPatch } from "@/lib/auth/members";
import { forgetAttendee } from "@/lib/attendance-store";
import { safe } from "@/lib/interact/http";

type Ctx = { params: Promise<{ mid: string }> };
const noStore = { headers: { "Cache-Control": "no-store" } };
const deny = () => NextResponse.json({ error: "Organisers only." }, { status: 403 });

/** Edit a member. { resetPassword: true } generates a new password and returns it once. */
export const PATCH = safe(async (req: Request, { params }: Ctx) => {
  if (!(await isOrganiser(req))) return deny();
  const { mid } = await params;
  const b = await req.json().catch(() => ({})) as { name?: unknown; role?: unknown; active?: unknown; password?: unknown; resetPassword?: unknown; profile?: unknown };
  const patch: MemberPatch = {};
  if (typeof b.name === "string") patch.name = b.name;
  if (b.role === "member" || b.role === "organiser") patch.role = b.role;
  if (typeof b.active === "boolean") patch.active = b.active;
  if (b.profile && typeof b.profile === "object") {
    const { photo: _p, ...rest } = b.profile as Record<string, unknown>;
    const bad = invalidContact(rest);
    if (bad) return NextResponse.json({ error: bad }, { status: 400 });
    patch.profile = rest as MemberPatch["profile"];
  } // pictures go through …/photo
  let shown: string | undefined;
  if (b.resetPassword === true) patch.password = shown = generatePassword();
  else if (typeof b.password === "string" && b.password) patch.password = shown = b.password;

  if (await wouldLeaveNoOrganiser(mid, patch)) return NextResponse.json({ error: "Keep at least one active organiser." }, { status: 400 });
  const r = await updateMember(mid, patch);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ member: r.member, ...(shown ? { password: shown } : {}) }, noStore);
});

export const DELETE = safe(async (req: Request, { params }: Ctx) => {
  if (!(await isOrganiser(req))) return deny();
  const { mid } = await params;
  const me = await currentSession(req);
  if (me?.uid === mid) return NextResponse.json({ error: "You can't delete your own account." }, { status: 400 });
  if (await wouldLeaveNoOrganiser(mid, { active: false })) return NextResponse.json({ error: "Keep at least one active organiser." }, { status: 400 });
  await deleteMember(mid);
  await forgetAttendee(mid);
  return NextResponse.json({ ok: true });
});

async function wouldLeaveNoOrganiser(id: string, patch: MemberPatch): Promise<boolean> {
  const m = await getMember(id);
  if (!m || m.role !== "organiser" || !m.active) return false;
  const demoted = patch.active === false || (patch.role !== undefined && patch.role !== "organiser");
  return demoted && (await countOrganisers()) <= 1;
}
