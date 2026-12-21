import { NextResponse } from "next/server";
import { playerView } from "@/lib/interact/quiz";
import { loadProgramme } from "@/lib/programme-store";
import { getQuizFull } from "@/lib/quiz-store";
import { deviceId, readGame } from "@/lib/interact/store";
import { safe } from "@/lib/interact/http";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ quizId: string }> };

/** Player state for this device (the correct answer only after the reveal). */
export const GET = safe(async (req: Request, { params }: Ctx) => {
  const { quizId } = await params;
  await loadProgramme();
  const quiz = await getQuizFull(quizId);
  if (!quiz) return NextResponse.json({ error: "unknown quiz" }, { status: 404 });
  const dev = deviceId(req);
  if (!dev) return NextResponse.json({ error: "missing device id" }, { status: 400 });
  return NextResponse.json(playerView(await readGame(quizId), quiz, dev), { headers: { "Cache-Control": "no-store" } });
});
