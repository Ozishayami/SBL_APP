import { NextResponse } from "next/server";
import { isOrganiser } from "@/lib/admin";
import { host, hostView, type HostAction } from "@/lib/interact/quiz";
import { getQuiz } from "@/lib/interact/sample-quizzes";
import { game } from "@/lib/interact/store";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ quizId: string }> };
const ACTIONS: HostAction[] = ["start", "reveal", "leaderboard", "next", "end", "reset"];

/** Organiser / big screen: full live state. */
export async function GET(req: Request, { params }: Ctx) {
  if (!isOrganiser(req)) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  const { quizId } = await params;
  const quiz = getQuiz(quizId);
  if (!quiz) return NextResponse.json({ error: "unknown quiz" }, { status: 404 });
  return NextResponse.json(hostView(game(quizId), quiz), { headers: { "Cache-Control": "no-store" } });
}

/** Organiser controls: { action: start | reveal | leaderboard | next | end | reset } */
export async function POST(req: Request, { params }: Ctx) {
  if (!isOrganiser(req)) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  const { quizId } = await params;
  const quiz = getQuiz(quizId);
  if (!quiz) return NextResponse.json({ error: "unknown quiz" }, { status: 404 });
  const { action } = await req.json().catch(() => ({})) as { action?: HostAction };
  if (!action || !ACTIONS.includes(action)) return NextResponse.json({ error: "invalid action" }, { status: 400 });
  const gm = game(quizId);
  const r = host(gm, quiz, action);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json(hostView(gm, quiz));
}
