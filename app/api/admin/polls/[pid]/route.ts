import { NextResponse } from "next/server";
import { isOrganiser } from "@/lib/admin";
import { deletePoll, updatePoll, withTally, type PollPatch } from "@/lib/poll-store";
import { safe } from "@/lib/interact/http";

type Ctx = { params: Promise<{ pid: string }> };
const deny = () => NextResponse.json({ error: "Organisers only." }, { status: 403 });

/** { state: "open" | "closed" | "draft" } · { showResults } · { question, options } (drafts only). */
export const PATCH = safe(async (req: Request, { params }: Ctx) => {
  if (!(await isOrganiser(req))) return deny();
  const { pid } = await params;
  const r = await updatePoll(pid, await req.json().catch(() => ({})) as PollPatch);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status ?? 400 });
  return NextResponse.json({ poll: await withTally(r.poll, null, true) });
});

export const DELETE = safe(async (req: Request, { params }: Ctx) => {
  if (!(await isOrganiser(req))) return deny();
  const { pid } = await params;
  if (!(await deletePoll(pid))) return NextResponse.json({ error: "Unknown poll." }, { status: 404 });
  return NextResponse.json({ ok: true });
});
