import { NextResponse } from "next/server";
import { isOrganiser } from "@/lib/admin";
import { hostView, type HostAction } from "@/lib/interact/quiz";
import { loadProgramme } from "@/lib/programme-store";
import { getQuizFull } from "@/lib/quiz-store";
import { quizHost, readGame } from "@/lib/interact/store";
import { safe } from "@/lib/interact/http";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ quizId: string }> };
const ACTIONS: HostAction[] = ["start", "reveal", "leaderboard", "next", "end", "reset"];

/** Organiser / big screen: full live state. */
export const GET = safe(async (req: Request, { params }: Ctx) => {
  if (!(await isOrganiser(req))) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  const { quizId } = await params;
  await loadProgramme();
  const quiz = await getQuizFull(quizId);
  if (!quiz) return NextResponse.json({ error: "unknown quiz" }, { status: 404 });
  return NextResponse.json(hostView(await readGame(quizId), quiz), { headers: { "Cache-Control": "no-store" } });
});

/** Organiser controls: { action: start | reveal | leaderboard | next | end | reset } */
export const POST = safe(async (req: Request, { params }: Ctx) => {
  if (!(await isOrganiser(req))) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  const { quizId } = await params;
  await loadProgramme();
  const quiz = await getQuizFull(quizId);
  if (!quiz) return NextResponse.json({ error: "unknown quiz" }, { status: 404 });
  const { action } = await req.json().catch(() => ({})) as { action?: HostAction };
  if (!action || !ACTIONS.includes(action)) return NextResponse.json({ error: "invalid action" }, { status: 400 });
  const { result, game } = await quizHost(quiz, action);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json(hostView(game, quiz));
});
