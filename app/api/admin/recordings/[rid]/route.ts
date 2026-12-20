import { NextResponse } from "next/server";
import { isOrganiser } from "@/lib/admin";
import { getRecordingById, transcribeRecording, updateRecording } from "@/lib/recordings-store";
import { safe } from "@/lib/interact/http";

export const maxDuration = 300; // transcription of a long recording
type Ctx = { params: Promise<{ rid: string }> };
const deny = () => NextResponse.json({ error: "Organisers only." }, { status: 403 });

/** Link to a session, rename, hide/show. */
export const PATCH = safe(async (req: Request, { params }: Ctx) => {
  if (!(await isOrganiser(req))) return deny();
  const { rid } = await params;
  const b = await req.json().catch(() => ({})) as { sessionId?: unknown; title?: unknown; hidden?: unknown };
  const rec = await updateRecording(rid, {
    ...(b.sessionId === null || typeof b.sessionId === "string" ? { sessionId: b.sessionId as string | null } : {}),
    ...(b.title === null || typeof b.title === "string" ? { title: b.title as string | null } : {}),
    ...(typeof b.hidden === "boolean" ? { hidden: b.hidden } : {}),
  });
  if (!rec) return NextResponse.json({ error: "Unknown recording." }, { status: 404 });
  return NextResponse.json({ recording: rec });
});

/** { action: "transcribe" }: (re)run Deepgram on the recording. Waits for the result. */
export const POST = safe(async (req: Request, { params }: Ctx) => {
  if (!(await isOrganiser(req))) return deny();
  const { rid } = await params;
  const b = await req.json().catch(() => ({})) as { action?: string };
  if (b.action !== "transcribe") return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  if (!(await getRecordingById(rid))) return NextResponse.json({ error: "Unknown recording." }, { status: 404 });
  await transcribeRecording(rid);
  return NextResponse.json({ recording: await getRecordingById(rid) });
});
