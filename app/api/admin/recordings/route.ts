import { after, NextResponse } from "next/server";
import { isOrganiser } from "@/lib/admin";
import { advancePending, listRecordings, syncFromMux, transcribeRecording } from "@/lib/recordings-store";
import { createUpload, muxConfigured } from "@/lib/mux";
import { getSession } from "@/lib/data";
import { loadProgramme } from "@/lib/programme-store";
import { safe } from "@/lib/interact/http";

export const maxDuration = 300; // transcriptions started here run after the reply
const noStore = { headers: { "Cache-Control": "no-store" } };
const deny = () => NextResponse.json({ error: "Organisers only." }, { status: 403 });

/** All recordings. Also moves unfinished ones along (Mux state, start transcription), so uploads finish without the webhook. */
export const GET = safe(async (req: Request) => {
  if (!(await isOrganiser(req))) return deny();
  const start = await advancePending();
  if (start.length) after(async () => { for (const id of start) await transcribeRecording(id); });
  return NextResponse.json({ muxConfigured: muxConfigured(), recordings: await listRecordings({ includeHidden: true }) }, noStore);
});

/** Same-site origin of the organiser's browser, for the upload URL's CORS. */
function browserOrigin(req: Request): string {
  const own = new URL(req.url);
  const o = req.headers.get("origin");
  try { if (o && new URL(o).host === (req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? own.host)) return o; } catch { /* fall through */ }
  return own.origin;
}

/**
 * { action: "sync" }: pull in recordings the webhook missed.
 * { action: "upload", sessionId }: a Mux upload URL; the browser PUTs the file to it.
 */
export const POST = safe(async (req: Request) => {
  if (!(await isOrganiser(req))) return deny();
  const b = await req.json().catch(() => ({})) as { action?: string; sessionId?: string };
  if (b.action === "upload") {
    if (!muxConfigured()) return NextResponse.json({ error: "Mux isn't set up on the server yet (MUX_TOKEN_ID and MUX_TOKEN_SECRET)." }, { status: 503 });
    await loadProgramme();
    if (!b.sessionId || !getSession(b.sessionId)) return NextResponse.json({ error: "Unknown session." }, { status: 404 });
    const up = await createUpload(b.sessionId, browserOrigin(req));
    return NextResponse.json({ uploadId: up.id, url: up.url }, noStore);
  }
  if (b.action !== "sync") return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  const found = await syncFromMux();
  return NextResponse.json({ found, recordings: await listRecordings({ includeHidden: true }) }, noStore);
});
