import { NextResponse } from "next/server";
import { answer } from "@/lib/interact/quiz";
import { getQuiz } from "@/lib/interact/sample-quizzes";
import { deviceId, game } from "@/lib/interact/store";

type Ctx = { params: Promise<{ quizId: string }> };

/** { index, option } — timing is measured on the server. */
export async function POST(req: Request, { params }: Ctx) {
  const { quizId } = await params;
  const quiz = getQuiz(quizId);
  if (!quiz) return NextResponse.json({ error: "unknown quiz" }, { status: 404 });
  const dev = deviceId(req);
  if (!dev) return NextResponse.json({ error: "missing device id" }, { status: 400 });
  const { index, option } = await req.json().catch(() => ({})) as { index?: unknown; option?: unknown };
  const r = answer(game(quizId), quiz, dev, index, option);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ ok: true }); // correctness is revealed later
}
