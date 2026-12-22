import { NextResponse } from "next/server";
import { currentSession, isOrganiser } from "@/lib/admin";
import { loadProgramme } from "@/lib/programme-store";
import { getRecordingById, getTranscript, visibleToMembers } from "@/lib/recordings-store";
import { mayRead } from "@/lib/reading-limit";
import { safe } from "@/lib/interact/http";

type Ctx = { params: Promise<{ rid: string }> };

/** Stored transcript (with speakers) of a real recording. */
export const GET = safe(async (req: Request, { params }: Ctx) => {
  const { rid } = await params;
  const rec = await getRecordingById(rid);
  await loadProgramme();
  const organiser = await isOrganiser(req);
  if (!rec || !(visibleToMembers(rec) || organiser)) return NextResponse.json({ error: "Unknown recording." }, { status: 404 });
  if (!organiser && rec.transcriptStatus === "ready") {
    const s = await currentSession(req);
    if (!s || !(await mayRead(s.uid, rid))) return NextResponse.json({ error: "Too many transcripts opened. Try again in an hour." }, { status: 429, headers: { "Cache-Control": "no-store" } });
  }
  const segments = rec.transcriptStatus === "ready" ? await getTranscript(rid) : null;
  return NextResponse.json({ status: rec.transcriptStatus, segments }, { headers: { "Cache-Control": "private, max-age=60" } });
});
