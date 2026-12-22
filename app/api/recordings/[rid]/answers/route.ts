import { NextResponse } from "next/server";
import { isOrganiser } from "@/lib/admin";
import { loadProgramme } from "@/lib/programme-store";
import { getRecordingById, getTranscript, visibleToMembers } from "@/lib/recordings-store";
import { readBoard } from "@/lib/interact/store";
import { matchQuestions, type AnswerSpot } from "@/lib/transcript/qa-match";
import { safe } from "@/lib/interact/http";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ rid: string }> };

// Same questions + same transcript give the same answer: keep recent results.
const cache = new Map<string, AnswerSpot[]>();

/**
 * Where each of the session's Q&A questions was answered in this recording.
 * Members only (the transcript is). No questions on the board: nothing is searched.
 */
export const GET = safe(async (req: Request, { params }: Ctx) => {
  const { rid } = await params;
  const rec = await getRecordingById(rid);
  await loadProgramme();
  if (!rec || !(visibleToMembers(rec) || await isOrganiser(req))) return NextResponse.json({ error: "Unknown recording." }, { status: 404 });
  const headers = { "Cache-Control": "private, max-age=30" };
  if (!rec.sessionId || rec.transcriptStatus !== "ready") return NextResponse.json({ answers: [] }, { headers });

  const questions = (await readBoard(rec.sessionId)).questions
    .filter(q => q.status === "approved" || q.status === "answered")
    .map(q => ({ id: q.id, text: q.text }));
  if (!questions.length) return NextResponse.json({ answers: [] }, { headers });

  const key = `${rid}|${rec.sessionId}|${questions.map(q => `${q.id}:${q.text}`).join("|")}`;
  let answers = cache.get(key);
  if (!answers) {
    const segments = await getTranscript(rid);
    answers = segments ? matchQuestions(segments, questions) : [];
    if (cache.size > 200) cache.clear();
    cache.set(key, answers);
  }
  return NextResponse.json({ answers }, { headers });
});
