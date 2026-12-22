import { NextResponse } from "next/server";
import { getSession, speakers } from "@/lib/data";
import { loadProgramme } from "@/lib/programme-store";
import { isOrganiser } from "@/lib/admin";
import { getLabels, labelsPersistent, saveLabels } from "@/lib/labels-store";
import { safe } from "@/lib/interact/http";
import { parseLabels } from "@/lib/transcript/labels";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** Public: current speaker labels for a session (attendee transcript screens poll this). */
export const GET = safe(async (_req: Request, { params }: Ctx) => {
  await loadProgramme();
  const { id } = await params;
  if (!getSession(id)) return NextResponse.json({ error: "unknown session" }, { status: 404 });
  const labels = await getLabels(id);
  return NextResponse.json({ labels, persistent: labelsPersistent() }, { headers: { "Cache-Control": "no-store" } });
});

/** Organiser only: replace the session's labels. */
export const PUT = safe(async (req: Request, { params }: Ctx) => {
  await loadProgramme(true); // fresh: a speaker may have been added a moment ago on another server instance
  const { id } = await params;
  if (!(await isOrganiser(req))) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  if (!getSession(id)) return NextResponse.json({ error: "unknown session" }, { status: 404 });
  const labels = parseLabels(await req.json().catch(() => null), pid => speakers.some(s => s.id === pid));
  if (!labels) return NextResponse.json({ error: "invalid labels" }, { status: 400 });
  try {
    const saved = await saveLabels(id, labels);
    return NextResponse.json({ labels: saved, persistent: labelsPersistent() });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "could not save" }, { status: 502 });
  }
});
