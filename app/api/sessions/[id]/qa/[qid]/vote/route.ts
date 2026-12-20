import { NextResponse } from "next/server";
import { deviceId, qaVote } from "@/lib/interact/store";
import { safe } from "@/lib/interact/http";

type Ctx = { params: Promise<{ id: string; qid: string }> };

/** Toggle this device's upvote. */
export const POST = safe(async (req: Request, { params }: Ctx) => {
  const { id, qid } = await params;
  const dev = deviceId(req);
  if (!dev) return NextResponse.json({ error: "missing device id" }, { status: 400 });
  if (!/^[a-z0-9_]{1,40}$/i.test(qid)) return NextResponse.json({ error: "unknown question" }, { status: 404 });
  const r = await qaVote(id, qid, dev);
  if (!r) return NextResponse.json({ error: "can't vote on this question" }, { status: 409 });
  return NextResponse.json(r);
});
