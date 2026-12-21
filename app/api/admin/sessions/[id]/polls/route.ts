import { NextResponse } from "next/server";
import { isOrganiser } from "@/lib/admin";
import { createPoll, pollsFor, withTally } from "@/lib/poll-store";
import { getSession } from "@/lib/data";
import { loadProgramme } from "@/lib/programme-store";
import { safe } from "@/lib/interact/http";

type Ctx = { params: Promise<{ id: string }> };
const deny = () => NextResponse.json({ error: "Organisers only." }, { status: 403 });

/** All of a session's polls with live results. */
export const GET = safe(async (req: Request, { params }: Ctx) => {
  if (!(await isOrganiser(req))) return deny();
  await loadProgramme();
  const { id } = await params;
  if (!getSession(id)) return NextResponse.json({ error: "Unknown session." }, { status: 404 });
  const polls = await Promise.all((await pollsFor(id)).map(p => withTally(p, null)));
  return NextResponse.json({ polls }, { headers: { "Cache-Control": "no-store" } });
});

/** { question, options[], showResults? }: a new draft poll. */
export const POST = safe(async (req: Request, { params }: Ctx) => {
  if (!(await isOrganiser(req))) return deny();
  await loadProgramme();
  const { id } = await params;
  if (!getSession(id)) return NextResponse.json({ error: "Unknown session." }, { status: 404 });
  const r = await createPoll(id, await req.json().catch(() => ({})));
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
  return NextResponse.json({ poll: await withTally(r.poll, null) }, { status: 201 });
});
