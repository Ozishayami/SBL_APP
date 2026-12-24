import { NextResponse } from "next/server";
import { isOrganiser } from "@/lib/admin";
import { joinSettings, recordMove, report, saveJoinSettings } from "@/lib/attendance-store";
import { getEvent } from "@/lib/data";
import { safe } from "@/lib/interact/http";
import { loadProgramme } from "@/lib/programme-store";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ slug: string }> };
const reply = (data: object, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });

async function event(req: Request, params: Ctx["params"]) {
  if (!(await isOrganiser(req))) return { res: reply({ error: "Organisers only." }, 403) };
  const { slug } = await params, p = await loadProgramme();
  return p.sample || !getEvent(slug) ? { res: reply({ error: "Unknown event." }, 404) } : { slug };
}

/** Joining rules, and who has joined, is in the building, listened and viewed slides. ?fresh=1 skips the short cache. */
export const GET = safe(async (req: Request, { params }: Ctx) => {
  const e = await event(req, params);
  if (!e.slug) return e.res!;
  const [settings, r] = await Promise.all([joinSettings(e.slug), report(e.slug, new URL(req.url).searchParams.has("fresh"))]);
  return reply({ settings, report: r });
});

/** Set up or change joining: { open?, listOnly?, newCode?, geo?, delegates? (pasted list) }. */
export const PUT = safe(async (req: Request, { params }: Ctx) => {
  const e = await event(req, params);
  if (!e.slug) return e.res!;
  const r = await saveJoinSettings(e.slug, await req.json().catch(() => ({})));
  return r.ok ? reply({ settings: r.settings, skipped: r.skipped }) : reply({ error: r.error }, 400);
});

/** Staff check someone in or out: { member, action: "in" | "out" }. */
export const POST = safe(async (req: Request, { params }: Ctx) => {
  const e = await event(req, params);
  if (!e.slug) return e.res!;
  const b = await req.json().catch(() => ({})) as { member?: unknown; action?: unknown };
  if (typeof b.member !== "string" || (b.action !== "in" && b.action !== "out")) return reply({ error: "Invalid request." }, 400);
  if (!(await recordMove(e.slug, b.member, b.action, "staff"))) return reply({ error: "They haven't joined this event." }, 404);
  return reply({ report: await report(e.slug, true) });
});
