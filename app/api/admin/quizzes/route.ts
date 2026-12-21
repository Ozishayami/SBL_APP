import { NextResponse } from "next/server";
import { isOrganiser } from "@/lib/admin";
import { sessions } from "@/lib/data";
import { invalidateProgramme, loadProgramme } from "@/lib/programme-store";
import { saveQuiz } from "@/lib/quiz-store";
import { safe } from "@/lib/interact/http";

/** Organisers: create a quiz { title, sessionId, questions: [{ text, options[2–4], correct, seconds }] }. */
export const POST = safe(async (req: Request) => {
  if (!(await isOrganiser(req))) return NextResponse.json({ error: "Organisers only." }, { status: 403 });
  await loadProgramme();
  const r = await saveQuiz(null, await req.json().catch(() => ({})), new Set(sessions.map(s => s.id)));
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
  invalidateProgramme();
  return NextResponse.json({ quiz: r.quiz });
});
