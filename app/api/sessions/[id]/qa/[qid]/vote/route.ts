import { NextResponse } from "next/server";
import { vote } from "@/lib/interact/qa";
import { board, deviceId } from "@/lib/interact/store";

type Ctx = { params: Promise<{ id: string; qid: string }> };

/** Toggle this device's upvote. */
export async function POST(req: Request, { params }: Ctx) {
  const { id, qid } = await params;
  const dev = deviceId(req);
  if (!dev) return NextResponse.json({ error: "missing device id" }, { status: 400 });
  const q = vote(board(id), qid, dev);
  if (!q) return NextResponse.json({ error: "can't vote on this question" }, { status: 409 });
  return NextResponse.json({ votes: q.voters.length, voted: q.voters.includes(dev) });
}
