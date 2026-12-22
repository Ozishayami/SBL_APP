import { NextResponse } from "next/server";
import { sessionFrom } from "@/lib/auth/session";
import { getMember, updateMember } from "@/lib/auth/members";
import { safe } from "@/lib/interact/http";
import { loadBodies } from "@/lib/programme-store";

export const dynamic = "force-dynamic";
const reply = (data: object, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });

/** NBA bodies the signed-in person follows. */
export const GET = safe(async (req: Request) => {
  const s = await sessionFrom(req);
  if (!s) return reply({ error: "Sign in first." }, 401);
  return reply({ following: (await getMember(s.uid))?.profile.following ?? [] });
});

/** Body: { id, on }. Follow or unfollow one body. */
export const PUT = safe(async (req: Request) => {
  const s = await sessionFrom(req);
  if (!s) return reply({ error: "Sign in first." }, 401);
  const { id, on } = await req.json().catch(() => ({})) as { id?: unknown; on?: unknown };
  if (typeof id !== "string" || typeof on !== "boolean" || (on && !(await loadBodies()).some(b => b.id === id))) return reply({ error: "No such body." }, 400);
  const p = (await getMember(s.uid))?.profile ?? {};
  const already = p.following?.includes(id), rest = (p.following ?? []).filter(x => x !== id);
  const r = await updateMember(s.uid, { profile: { following: on ? [...rest, id] : rest, followSince: { ...p.followSince, ...(on && !already ? { [id]: Date.now() } : {}) } } });
  return r.ok ? reply({ following: r.member.profile.following ?? [] }) : reply({ error: r.error }, r.status);
});
