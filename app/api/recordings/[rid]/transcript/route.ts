import { NextResponse } from "next/server";
import { getRecordingById, getTranscript } from "@/lib/recordings-store";
import { safe } from "@/lib/interact/http";

type Ctx = { params: Promise<{ rid: string }> };

/** Stored transcript (with speakers) of a real recording. */
export const GET = safe(async (_req: Request, { params }: Ctx) => {
  const { rid } = await params;
  const rec = await getRecordingById(rid);
  if (!rec || rec.hidden) return NextResponse.json({ error: "Unknown recording." }, { status: 404 });
  const segments = rec.transcriptStatus === "ready" ? await getTranscript(rid) : null;
  return NextResponse.json({ status: rec.transcriptStatus, segments }, { headers: { "Cache-Control": "private, max-age=60" } });
});
