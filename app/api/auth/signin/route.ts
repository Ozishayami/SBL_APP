import { NextResponse } from "next/server";
import { authenticate, normaliseUsername } from "@/lib/auth/members";
import { COOKIE, authConfigured, cookieOptions, signSession } from "@/lib/auth/session";
import { blocked, clearFails, recordFail } from "@/lib/auth/rate-limit";

export async function POST(req: Request) {
  if (!authConfigured()) return NextResponse.json({ error: "Sign-in isn't set up on this server yet (SESSION_SECRET missing)." }, { status: 503 });
  const body = await req.json().catch(() => null) as { username?: unknown; password?: unknown } | null;
  const username = typeof body?.username === "string" ? normaliseUsername(body.username) : "";
  const password = typeof body?.password === "string" ? body.password : "";
  if (!username || !password || username.length > 40 || password.length > 200) return NextResponse.json({ error: "Enter your username and password." }, { status: 400 });

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  const key = `${username}|${ip}`;
  if (blocked(key)) return NextResponse.json({ error: "Too many attempts. Try again in 15 minutes." }, { status: 429 });

  let member;
  try { member = await authenticate(username, password); }
  catch (e) { console.error("signin", e); return NextResponse.json({ error: "Sign-in is unavailable right now. Try again shortly." }, { status: 503 }); }
  if (!member) { recordFail(key); return NextResponse.json({ error: "Wrong username or password." }, { status: 401 }); }
  clearFails(key);

  const res = NextResponse.json({ user: { username: member.username, name: member.name, role: member.role } });
  res.cookies.set(COOKIE, await signSession({ uid: member.id, u: member.username, n: member.name, r: member.role, v: member.sessionVersion }), cookieOptions());
  return res;
}
