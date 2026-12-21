import { NextResponse } from "next/server";
import { currentSession } from "@/lib/admin";
import { forVoter, vote } from "@/lib/poll-store";
import { safe } from "@/lib/interact/http";

type Ctx = { params: Promise<{ id: string; pid: string }> };

/** { option }: vote (or change your vote) while the poll is open. Signed-in members only. */
export const POST = safe(async (req: Request, { params }: Ctx) => {
  const me = await currentSession(req);
  if (!me) return NextResponse.json({ error: "Sign in to vote." }, { status: 401 });
  const { id, pid } = await params;
  const b = await req.json().catch(() => ({})) as { option?: unknown };
  const r = await vote(id, pid, me.uid, Number(b.option));
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ poll: me.r === "organiser" ? r.view : forVoter(r.view) });
});
