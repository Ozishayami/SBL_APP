import { NextResponse } from "next/server";
import { randomInt } from "node:crypto";
import { COOKIE, authConfigured, cookieOptions, sessionFrom, signSession } from "@/lib/auth/session";
import { createMember, getMember, updateMember, type Member } from "@/lib/auth/members";
import { isEventDay, move, normaliseCall, present, sameName, type Attendee } from "@/lib/attendance";
import { callTaken, delegate, eventForCode, getAttendee, joinSettings, saveAttendee, validDoor } from "@/lib/attendance-store";
import { getEvent } from "@/lib/data";
import { safe } from "@/lib/interact/http";
import { loadProgramme } from "@/lib/programme-store";

export const dynamic = "force-dynamic";
const reply = (data: object, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });

/** Wrong codes per address: generous, because everyone at a venue shares one, but far too few to guess a code. */
const misses = new Map<string, { n: number; until: number }>();
const ipOf = (req: Request) => req.headers.get("x-forwarded-for")?.split(",")[0]!.trim() || "local";
const tooMany = (ip: string) => { const m = misses.get(ip); return Boolean(m && m.until > Date.now() && m.n >= 60); };
const miss = (ip: string) => { const m = misses.get(ip); if (m && m.until > Date.now()) m.n++; else { if (misses.size > 5000) misses.clear(); misses.set(ip, { n: 1, until: Date.now() + 15 * 60_000 }); } };

async function find(req: Request, code: unknown) {
  const ip = ipOf(req);
  if (tooMany(ip)) return { error: "Too many wrong codes. Try again in 15 minutes.", status: 429 };
  await loadProgramme();
  const slug = typeof code === "string" ? await eventForCode(code) : null, ev = slug ? getEvent(slug) : undefined;
  if (!slug || !ev || ev.published === false) { miss(ip); return { error: "That code doesn't match an event. Check it and try again.", status: 404 }; }
  const set = (await joinSettings(slug))!;
  return { slug, ev, set };
}

/** What a code opens: ?c=<code>&d=<door token>. */
export const GET = safe(async (req: Request) => {
  const q = new URL(req.url).searchParams, f = await find(req, q.get("c"));
  if ("error" in f) return reply({ error: f.error }, f.status);
  const s = await sessionFrom(req), a = s ? await getAttendee(f.slug, s.uid) : null;
  return reply({
    event: { slug: f.slug, title: f.ev.title, dateLabel: f.ev.dateLabel, venue: f.ev.venue },
    open: f.set.open, listOnly: f.set.listOnly, atDoor: await validDoor(f.slug, f.set.code, q.get("d")) && isEventDay(f.ev, Date.now()),
    me: s ? { name: s.n, staff: s.r === "organiser", joined: Boolean(a) } : null,
  });
});

/** Join: { code, door?, call?, and for a new account name, organization?, password }. */
export const POST = safe(async (req: Request) => {
  if (!authConfigured()) return reply({ error: "Joining isn't set up on this server yet." }, 503);
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const f = await find(req, b.code);
  if ("error" in f) return reply({ error: f.error }, f.status);
  const { slug, ev, set } = f, now = Date.now();
  const str = (v: unknown, n: number) => typeof v === "string" ? v.trim().slice(0, n) : "";
  const atDoor = await validDoor(slug, set.code, b.door) && isEventDay(ev, now);

  const s = await sessionFrom(req);
  if (s?.r === "organiser") return reply({ error: "You're signed in as staff. Attendees join with their own account." }, 403);
  const me = s ? await getMember(s.uid) : null;
  const had = me ? await getAttendee(slug, me.id) : null;
  const done = (a: Attendee, extra: object = {}) => reply({ slug, checkedIn: present(a, now), ...extra });
  if (had) return done(atDoor ? await saveAttendee(move(had, "in", "door", now)) : had);

  if (!set.open) return reply({ error: "Joining is closed for this event. Ask the organisers." }, 403);
  const typed = str(b.call, 40), call = typed ? normaliseCall(typed) : me?.profile.callNumber ?? null;
  if (typed && !call) return reply({ error: "That call number doesn't look right. It's on your call-to-bar certificate, e.g. SCN 012345." }, 400);
  const name = me?.name ?? str(b.name, 120);
  if (name.length < 3) return reply({ error: "Enter your full name." }, 400);
  if (!call && set.listOnly) return reply({ error: "This event is for registered delegates. Enter your call number." }, 400);
  const d = call && set.delegates ? await delegate(slug, call) : null, listed = Boolean(d && sameName(d.name, name));
  if (set.listOnly && !listed) return reply({ error: "We couldn't find that name and call number on the delegate list. Check both, or ask at the registration desk." }, 403);
  if (call && await callTaken(slug, call, me?.id ?? null)) return reply({ error: "Someone has already joined with that call number. If it was you, sign in. If not, tell the registration desk.", signIn: true }, 409);

  let member: Member | null = me, created = false;
  if (!member) {
    const password = typeof b.password === "string" ? b.password : "";
    if (password.length < 8 || password.length > 200) return reply({ error: "Choose a password with at least 8 characters." }, 400);
    const base = name.toLowerCase().normalize("NFKD").replace(/[^a-z\s]/g, "").trim().split(/\s+/).slice(0, 2).join(".").slice(0, 28) || "guest";
    for (let i = 0; i < (call ? 1 : 4) && !member; i++) {
      const r = await createMember({ username: call ? call.toLowerCase() : `${base}.${randomInt(1000, 10000)}`, name, role: "member", password });
      if (r.ok) { member = r.member; created = true; }
      else if (r.status !== 409) return reply({ error: r.error }, r.status);
    }
    if (!member) return reply({ error: call ? "That call number already has an account. Sign in to join." : "Couldn't create the account. Try again.", signIn: Boolean(call) }, 409);
  }
  // Straight into the event: the rest of the profile can wait (Profile → Edit profile).
  if (created || (call && !member.profile.callNumber)) {
    await updateMember(member.id, { profile: { ...(call ? { callNumber: call } : {}), ...(created ? { organization: str(b.organization, 160) || undefined, completedMs: now } : {}) } });
  }
  let a: Attendee = { slug, memberId: member.id, name, call, listed, joinedMs: now, via: atDoor ? "door" : "code", moves: [], seenMs: 0 };
  if (atDoor) a = move(a, "in", "door", now);
  await saveAttendee(a);
  const res = done(a, created ? { username: member.username } : {});
  if (created) res.cookies.set(COOKIE, await signSession({ uid: member.id, u: member.username, n: member.name, r: member.role, v: member.sessionVersion }), cookieOptions());
  return res;
});
