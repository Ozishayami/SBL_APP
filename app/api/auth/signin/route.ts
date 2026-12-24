import { NextResponse } from "next/server";
import { authenticate, normaliseUsername } from "@/lib/auth/members";
import { COOKIE, authConfigured, cookieOptions, signSession } from "@/lib/auth/session";
import { normaliseCall } from "@/lib/attendance";
import { blocked, clearFails, recordFail } from "@/lib/auth/rate-limit";

export async function POST(req: Request) {
  if (!authConfigured()) return NextResponse.json({ error: "Sign-in isn't set up on this server yet (SESSION_SECRET missing)." }, { status: 503 });
  const body = await req.json().catch(() => null) as { username?: unknown; password?: unknown } | null;
  // People who joined with a call number sign in with it, however they write it (SCN 012345, scn/12345, 12345).
  const typed = typeof body?.username === "string" ? body.username.trim() : "";
  const username = normaliseUsername(/^(scn[\s/.-]*)?\d{1,7}$/i.test(typed) ? normaliseCall(typed) ?? typed : typed);
  const password = typeof body?.password === "string" ? body.password : "";
  if (!username || !password || username.length > 40 || password.length > 200) return NextResponse.json({ error: "Enter your username and password." }, { status: 400 });

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  const key = `${username}|${ip}`;
  if (blocked(key)) return NextResponse.json({ error: "Too many attempts. Try again in 15 minutes." }, { status: 429 });

  let member;
  try {
    member = await authenticate(username, password);
    const asTyped = normaliseUsername(typed);
    if (!member && asTyped !== username) member = await authenticate(asTyped, password); // an older username that is all digits
  }
  catch (e) { console.error("signin", e); return NextResponse.json({ error: "Sign-in is unavailable right now. Try again shortly." }, { status: 503 }); }
  if (!member) { recordFail(key); return NextResponse.json({ error: "Wrong username or password." }, { status: 401 }); }
  clearFails(key);

  const res = NextResponse.json({ user: { username: member.username, name: member.name, role: member.role } });
  res.cookies.set(COOKIE, await signSession({ uid: member.id, u: member.username, n: member.name, r: member.role, v: member.sessionVersion }), cookieOptions());
  return res;
}
