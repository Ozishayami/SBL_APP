import { NextResponse } from "next/server";
import { currentSession } from "@/lib/admin";
import { maySearch } from "@/lib/reading-limit";
import { safe } from "@/lib/interact/http";
import { searchRecordings } from "@/lib/transcript-search";

export const dynamic = "force-dynamic";

/** Members: what was said in published recordings. ?q= (3 to 100 characters). */
export const GET = safe(async (req: Request) => {
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 100);
  const s = await currentSession(req);
  if (!s || !maySearch(s.uid)) return NextResponse.json({ error: "Too many searches. Wait a minute and try again." }, { status: 429, headers: { "Cache-Control": "no-store" } });
  const hits = q.length < 3 ? [] : await searchRecordings(q);
  return NextResponse.json({ hits }, { headers: { "Cache-Control": "private, max-age=60" } });
});
