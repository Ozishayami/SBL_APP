import { NextResponse } from "next/server";
import { isOrganiser } from "@/lib/admin";
import { listRecordings, recordingSrc, visibleToMembers } from "@/lib/recordings-store";
import { getSession } from "@/lib/data";
import { loadProgramme } from "@/lib/programme-store";
import { safe } from "@/lib/interact/http";

export const dynamic = "force-dynamic";

/** Real recordings of the conference stream, with signed (members-only) playback URLs. */
export const GET = safe(async (req: Request) => {
  await loadProgramme();
  const organiser = await isOrganiser(req);
  const recs = (await listRecordings()).filter(r => r.status === "ready" && (organiser || visibleToMembers(r)));
  const items = await Promise.all(recs.map(async r => {
    const s = r.sessionId ? getSession(r.sessionId) : null;
    return {
      id: r.id, sessionId: r.sessionId, eventSlug: s?.eventSlug ?? null,
      title: r.title || s?.title || `Recording ${new Date(r.createdMs).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`,
      durationSec: r.durationSec, createdMs: r.createdMs,
      hasTranscript: r.transcriptStatus === "ready", src: await recordingSrc(r),
    };
  }));
  return NextResponse.json({ items }, { headers: { "Cache-Control": "no-store" } });
});
