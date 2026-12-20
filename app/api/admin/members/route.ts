import { NextResponse } from "next/server";
import { isOrganiser } from "@/lib/admin";
import { createMember, generatePassword, listMembers } from "@/lib/auth/members";
import { safe } from "@/lib/interact/http";

const noStore = { headers: { "Cache-Control": "no-store" } };
const deny = () => NextResponse.json({ error: "Organisers only." }, { status: 403 });

export const GET = safe(async (req: Request) => {
  if (!(await isOrganiser(req))) return deny();
  return NextResponse.json({ members: await listMembers() }, noStore);
});

/** Create a member. Leave password empty to generate one; it is returned once, here only. */
export const POST = safe(async (req: Request) => {
  if (!(await isOrganiser(req))) return deny();
  const b = await req.json().catch(() => ({})) as { username?: unknown; name?: unknown; role?: unknown; password?: unknown };
  const password = typeof b.password === "string" && b.password ? b.password : generatePassword();
  const r = await createMember({
    username: String(b.username ?? ""), name: String(b.name ?? ""),
    role: b.role === "organiser" ? "organiser" : "member", password,
  });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ member: r.member, password }, noStore);
});
