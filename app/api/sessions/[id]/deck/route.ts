import { NextResponse } from "next/server";
import { canPresent, currentSession, isOrganiser } from "@/lib/admin";
import { getSession } from "@/lib/data";
import { deckSlides, deleteDeck, getDeck, loadProgramme, saveDeck, setDeckLive } from "@/lib/programme-store";
import { safe } from "@/lib/interact/http";

type Ctx = { params: Promise<{ id: string }> };
const noStore = { headers: { "Cache-Control": "no-store" } };

async function guard(req: Request, params: Ctx["params"]): Promise<{ error: Response } | { id: string }> {
  await loadProgramme();
  const { id } = await params;
  const session = getSession(id);
  if (!session) return { error: NextResponse.json({ error: "Unknown session." }, { status: 404 }) };
  if (!(await canPresent(req, session.speakerIds))) return { error: NextResponse.json({ error: "Only this session's speakers and organisers." }, { status: 403 }) };
  return { id };
}

const view = (d: Awaited<ReturnType<typeof getDeck>>) => d && { name: d.name, live: d.live, updatedMs: d.updatedMs, slides: deckSlides(d) };

/** The session's uploaded deck (speakers and organisers; members see it in the programme once live). */
export const GET = safe(async (req: Request, { params }: Ctx) => {
  const g = await guard(req, params);
  if ("error" in g) return g.error;
  return NextResponse.json({ deck: view(await getDeck(g.id)), organiser: await isOrganiser(req) }, noStore);
});

/** Replace the deck after uploading its pages: { name, pages: [{ f, w, h }] }. */
export const PUT = safe(async (req: Request, { params }: Ctx) => {
  const g = await guard(req, params);
  if ("error" in g) return g.error;
  const b = await req.json().catch(() => ({})) as { name?: string; pages?: unknown };
  const me = await currentSession(req);
  const r = await saveDeck(g.id, b.name ?? "", b.pages, me?.uid ?? "admin-token");
  return r.ok ? NextResponse.json({ deck: view(r.value) }, noStore) : NextResponse.json({ error: r.error }, { status: 400 });
});

/** Organisers: { live: boolean } — show or hide the slides for members and the venue screen. */
export const PATCH = safe(async (req: Request, { params }: Ctx) => {
  const g = await guard(req, params);
  if ("error" in g) return g.error;
  if (!(await isOrganiser(req))) return NextResponse.json({ error: "Only organisers can make slides live." }, { status: 403 });
  const b = await req.json().catch(() => ({})) as { live?: unknown };
  if (typeof b.live !== "boolean") return NextResponse.json({ error: "Send { live: true|false }." }, { status: 400 });
  const d = await setDeckLive(g.id, b.live);
  return d ? NextResponse.json({ deck: view(d) }, noStore) : NextResponse.json({ error: "No slides uploaded yet." }, { status: 404 });
});

export const DELETE = safe(async (req: Request, { params }: Ctx) => {
  const g = await guard(req, params);
  if ("error" in g) return g.error;
  await deleteDeck(g.id);
  return NextResponse.json({ ok: true });
});
