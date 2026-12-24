import { NextResponse } from "next/server";
import { sessionFrom } from "@/lib/auth/session";
import { type UsageIn } from "@/lib/attendance";
import { recordUsage } from "@/lib/attendance-store";
import { getEvent, getSession } from "@/lib/data";
import { safe } from "@/lib/interact/http";
import { loadProgramme } from "@/lib/programme-store";

/** A phone's report of what was listened to and which slides were viewed: { items: UsageIn[] }. Staff aren't counted. */
export const POST = safe(async (req: Request) => {
  const s = await sessionFrom(req);
  if (!s) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const b = await req.json().catch(() => ({})) as { items?: UsageIn[] };
  if ((await loadProgramme()).sample || s.r === "organiser") return NextResponse.json({ ok: true });
  const byEvent = new Map<string, UsageIn[]>();
  for (const it of Array.isArray(b.items) ? b.items.slice(0, 20) : []) {
    const ses = typeof it?.sessionId === "string" ? getSession(it.sessionId) : undefined;
    if (ses && getEvent(ses.eventSlug)?.published !== false) byEvent.set(ses.eventSlug, [...(byEvent.get(ses.eventSlug) ?? []), it]);
  }
  await Promise.all([...byEvent].map(([slug, items]) => recordUsage(slug, s.uid, items)));
  return NextResponse.json({ ok: true });
});
