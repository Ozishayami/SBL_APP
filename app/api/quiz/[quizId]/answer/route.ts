import { NextResponse } from "next/server";
import { loadProgramme } from "@/lib/programme-store";
import { getQuizFull } from "@/lib/quiz-store";
import { deviceId, quizAnswer } from "@/lib/interact/store";
import { safe } from "@/lib/interact/http";

type Ctx = { params: Promise<{ quizId: string }> };

/** { index, option } — timing is measured on the server. */
export const POST = safe(async (req: Request, { params }: Ctx) => {
  const { quizId } = await params;
  await loadProgramme();
  const quiz = await getQuizFull(quizId);
  if (!quiz) return NextResponse.json({ error: "unknown quiz" }, { status: 404 });
  const dev = deviceId(req);
  if (!dev) return NextResponse.json({ error: "missing device id" }, { status: 400 });
  const { index, option } = await req.json().catch(() => ({})) as { index?: unknown; option?: unknown };
  const r = await quizAnswer(quiz, dev, index, option);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ ok: true }); // correctness is revealed later
});
