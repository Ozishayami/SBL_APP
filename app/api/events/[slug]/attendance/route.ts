import { NextResponse } from "next/server";
import { sessionFrom } from "@/lib/auth/session";
import { isEventDay, place, present, type Attendee } from "@/lib/attendance";
import { getAttendee, joinSettings, recordMove } from "@/lib/attendance-store";
import { getEvent } from "@/lib/data";
import { safe } from "@/lib/interact/http";
import { loadProgramme } from "@/lib/programme-store";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ slug: string }> };
const reply = (data: object, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });

async function load(req: Request, params: Ctx["params"]) {
  const { slug } = await params, s = await sessionFrom(req);
  if (!s) return { res: reply({ error: "Sign in first." }, 401) };
  await loadProgramme();
  const ev = getEvent(slug), set = await joinSettings(slug);
  if (!ev || (ev.published === false && s.r !== "organiser")) return { res: reply({ error: "Unknown event." }, 404) };
  const view = (a: Attendee | null) => { const now = Date.now(), here = Boolean(a && present(a, now)); return { joinable: Boolean(set?.open) && s.r === "member", joined: Boolean(a), here, since: here ? a!.moves.at(-1)!.t : null, locate: Boolean(set?.geo), today: isEventDay(ev, now) }; };
  return { slug, s, set, ev, view };
}

/** The signed-in person's own state at this event. */
export const GET = safe(async (req: Request, { params }: Ctx) => {
  const c = await load(req, params);
  return "res" in c ? c.res! : reply(c.view(await getAttendee(c.slug, c.s.uid)));
});

/**
 * { action: "in" | "ping", lat, lng, accuracy } or { action: "out" }.
 * The position is compared with the venue and dropped: only "in" or "out" is ever stored.
 */
export const POST = safe(async (req: Request, { params }: Ctx) => {
  const c = await load(req, params);
  if ("res" in c) return c.res!;
  const b = await req.json().catch(() => ({})) as { action?: string; lat?: unknown; lng?: unknown; accuracy?: unknown };
  const a = await getAttendee(c.slug, c.s.uid);
  if (!a) return reply({ error: "Join the event first." }, 403);
  if (b.action === "out") return reply(c.view(await recordMove(c.slug, c.s.uid, "out", "self")));
  if (b.action !== "in" && b.action !== "ping") return reply({ error: "Invalid request." }, 400);
  if (!c.set?.geo) return reply({ error: "Location check-in isn't set up for this event. Scan the QR code at the entrance." }, 400);
  if (!isEventDay(c.ev, Date.now())) return reply({ error: "Check-in opens on the day of the event." }, 400);
  if (typeof b.lat !== "number" || typeof b.lng !== "number" || !(Math.abs(b.lat) <= 90) || !(Math.abs(b.lng) <= 180)) return reply({ error: "Your phone didn't share a location." }, 400);
  const where = place(c.set.geo, { lat: b.lat, lng: b.lng, accuracy: typeof b.accuracy === "number" && b.accuracy > 0 ? b.accuracy : 1000 });
  if (where === "inside") {
    // A phone that was brought back counts again, but not after they tapped "I'm leaving" or staff checked them out.
    if (b.action === "ping" && !present(a, Date.now()) && a.moves.at(-1)?.by !== "location") return reply(c.view(a));
    return reply(c.view(await recordMove(c.slug, c.s.uid, "in", "location")));
  }
  if (b.action === "ping") return reply(c.view(where === "outside" ? await recordMove(c.slug, c.s.uid, "out", "location") : a));
  return reply({ error: where === "outside" ? "You don't seem to be at the venue yet. If you are, scan the QR code at the entrance." : "Your phone's location isn't exact enough here. Scan the QR code at the entrance instead." }, 409);
});
