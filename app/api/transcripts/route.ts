import { NextResponse } from "next/server";
import { isOrganiser } from "@/lib/admin";
import { transcribeUrl } from "@/lib/transcript/deepgram";
import { toParagraphs, toWebVTT } from "@/lib/transcript/model";

export const dynamic = "force-dynamic";
export const maxDuration = 300; // long recordings take a while

/**
 * Organiser-only: transcribe a recording by URL (e.g. a Mux recording's audio.m4a).
 *   POST /api/transcripts  { "url": "https://..." }   header: Authorization: Bearer <ADMIN_TOKEN>
 * Returns segments, paragraphs and WebVTT subtitles. Saving them alongside the
 * recording happens once it is stored in Appwrite (not built yet).
 * Protected by ADMIN_TOKEN until organiser sign-in exists, because every call
 * costs Deepgram minutes.
 */
export async function POST(req: Request) {
  const key = process.env.DEEPGRAM_API_KEY;
  if (!key || !process.env.ADMIN_TOKEN) return NextResponse.json({ error: "DEEPGRAM_API_KEY and ADMIN_TOKEN must be set" }, { status: 503 });
  if (!isOrganiser(req)) return NextResponse.json({ error: "unauthorised" }, { status: 401 });

  const body = await req.json().catch(() => null) as { url?: string } | null;
  let url: URL;
  try { url = new URL(body?.url ?? ""); } catch { return NextResponse.json({ error: "url required" }, { status: 400 }); }
  if (url.protocol !== "https:") return NextResponse.json({ error: "https url required" }, { status: 400 });

  try {
    const segments = await transcribeUrl(url.toString(), key);
    return NextResponse.json({ segments, paragraphs: toParagraphs(segments), vtt: toWebVTT(segments) });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "transcription failed" }, { status: 502 });
  }
}
