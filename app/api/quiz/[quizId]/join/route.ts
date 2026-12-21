import { NextResponse } from "next/server";
import { loadProgramme } from "@/lib/programme-store";
import { getQuizFull } from "@/lib/quiz-store";
import { deviceId, quizJoin } from "@/lib/interact/store";
import { safe } from "@/lib/interact/http";

type Ctx = { params: Promise<{ quizId: string }> };

export const POST = safe(async (req: Request, { params }: Ctx) => {
  const { quizId } = await params;
  await loadProgramme();
  if (!(await getQuizFull(quizId))) return NextResponse.json({ error: "unknown quiz" }, { status: 404 });
  const dev = deviceId(req);
  if (!dev) return NextResponse.json({ error: "missing device id" }, { status: 400 });
  const { nickname } = await req.json().catch(() => ({})) as { nickname?: unknown };
  const r = await quizJoin(quizId, dev, nickname);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ nickname: r.value!.nickname });
});
