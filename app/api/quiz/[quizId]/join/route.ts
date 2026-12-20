import { NextResponse } from "next/server";
import { join } from "@/lib/interact/quiz";
import { getQuiz } from "@/lib/interact/sample-quizzes";
import { deviceId, game } from "@/lib/interact/store";

type Ctx = { params: Promise<{ quizId: string }> };

export async function POST(req: Request, { params }: Ctx) {
  const { quizId } = await params;
  if (!getQuiz(quizId)) return NextResponse.json({ error: "unknown quiz" }, { status: 404 });
  const dev = deviceId(req);
  if (!dev) return NextResponse.json({ error: "missing device id" }, { status: 400 });
  const { nickname } = await req.json().catch(() => ({})) as { nickname?: unknown };
  const r = join(game(quizId), dev, nickname);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ nickname: r.value!.nickname });
}
