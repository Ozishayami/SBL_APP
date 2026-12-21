import { NextResponse } from "next/server";
import { isOrganiser } from "@/lib/admin";
import { getSession } from "@/lib/data";
import { loadProgramme } from "@/lib/programme-store";
import { applyCaptionEvents, captionsSince, clearCaptions } from "@/lib/captions-store";
import { safe } from "@/lib/interact/http";
import type { TranscriptEvent } from "@/lib/transcript/model";

type Ctx = { params: Promise<{ id: string }> };
const noStore = { headers: { "Cache-Control": "no-store" } };

async function known(params: Ctx["params"]) {
  await loadProgramme();
  const { id } = await params;
  return getSession(id) ? id : null;
}

/** Members: caption segments changed since ?since=<ms> (0 = all). */
export const GET = safe(async (req: Request, { params }: Ctx) => {
  const id = await known(params);
  if (!id) return NextResponse.json({ error: "Unknown session." }, { status: 404 });
  const since = Math.max(0, Number(new URL(req.url).searchParams.get("since")) || 0);
  return NextResponse.json(await captionsSince(id, since), noStore);
});

/** Venue captions page (organisers): { events: TranscriptEvent[] }. */
export const POST = safe(async (req: Request, { params }: Ctx) => {
  if (!(await isOrganiser(req))) return NextResponse.json({ error: "Organisers only." }, { status: 403 });
  const id = await known(params);
  if (!id) return NextResponse.json({ error: "Unknown session." }, { status: 404 });
  const b = await req.json().catch(() => ({})) as { events?: TranscriptEvent[] };
  if (!Array.isArray(b.events)) return NextResponse.json({ error: "Send { events: [...] }." }, { status: 400 });
  return NextResponse.json({ applied: await applyCaptionEvents(id, b.events) });
});

/** Organisers: clear a session's captions (e.g. after a sound check). */
export const DELETE = safe(async (req: Request, { params }: Ctx) => {
  if (!(await isOrganiser(req))) return NextResponse.json({ error: "Organisers only." }, { status: 403 });
  const id = await known(params);
  if (!id) return NextResponse.json({ error: "Unknown session." }, { status: 404 });
  await clearCaptions(id);
  return NextResponse.json({ ok: true });
});
