import { NextResponse } from "next/server";
import { isOrganiser } from "@/lib/admin";
import { sessions } from "@/lib/data";
import { invalidateProgramme, loadProgramme } from "@/lib/programme-store";
import { deleteQuiz, getQuizFull, saveQuiz } from "@/lib/quiz-store";
import { safe } from "@/lib/interact/http";

type Ctx = { params: Promise<{ qid: string }> };
const deny = () => NextResponse.json({ error: "Organisers only." }, { status: 403 });

/** Full quiz with answers, for the editor. */
export const GET = safe(async (req: Request, { params }: Ctx) => {
  if (!(await isOrganiser(req))) return deny();
  await loadProgramme();
  const quiz = await getQuizFull((await params).qid);
  return quiz ? NextResponse.json({ quiz }, { headers: { "Cache-Control": "no-store" } }) : NextResponse.json({ error: "No such quiz." }, { status: 404 });
});

export const PUT = safe(async (req: Request, { params }: Ctx) => {
  if (!(await isOrganiser(req))) return deny();
  await loadProgramme();
  const r = await saveQuiz((await params).qid, await req.json().catch(() => ({})), new Set(sessions.map(s => s.id)));
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.error === "No such quiz." ? 404 : 400 });
  invalidateProgramme();
  return NextResponse.json({ quiz: r.quiz });
});

export const DELETE = safe(async (req: Request, { params }: Ctx) => {
  if (!(await isOrganiser(req))) return deny();
  await deleteQuiz((await params).qid);
  invalidateProgramme();
  return NextResponse.json({ ok: true });
});
