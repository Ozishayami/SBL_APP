import { NextResponse } from "next/server";
import { currentSession } from "@/lib/admin";
import { currentPoll, forVoter, withTally } from "@/lib/poll-store";
import { getSession } from "@/lib/data";
import { loadProgramme } from "@/lib/programme-store";
import { safe } from "@/lib/interact/http";

type Ctx = { params: Promise<{ id: string }> };

/** The session's open poll (or the last closed one) for a signed-in member. Organisers (venue screen) always get the results. */
export const GET = safe(async (req: Request, { params }: Ctx) => {
  await loadProgramme();
  const { id } = await params;
  if (!getSession(id)) return NextResponse.json({ error: "Unknown session." }, { status: 404 });
  const me = await currentSession(req);
  const p = await currentPoll(id);
  const view = p ? await withTally(p, me?.uid ?? null) : null;
  const poll = view ? (me?.r === "organiser" ? view : forVoter(view)) : null;
  return NextResponse.json({ poll, now: Date.now() }, { headers: { "Cache-Control": "no-store" } });
});
