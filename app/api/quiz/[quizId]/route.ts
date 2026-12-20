import { NextResponse } from "next/server";
import { playerView } from "@/lib/interact/quiz";
import { getQuiz } from "@/lib/interact/sample-quizzes";
import { deviceId, game } from "@/lib/interact/store";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ quizId: string }> };

/** Player state for this device (the correct answer only after the reveal). */
export async function GET(req: Request, { params }: Ctx) {
  const { quizId } = await params;
  const quiz = getQuiz(quizId);
  if (!quiz) return NextResponse.json({ error: "unknown quiz" }, { status: 404 });
  const dev = deviceId(req);
  if (!dev) return NextResponse.json({ error: "missing device id" }, { status: 400 });
  return NextResponse.json(playerView(game(quizId), quiz, dev), { headers: { "Cache-Control": "no-store" } });
}
