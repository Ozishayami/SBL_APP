import { NextResponse } from "next/server";
import { safe } from "@/lib/interact/http";
import { searchRecordings } from "@/lib/transcript-search";

export const dynamic = "force-dynamic";

/** Members: what was said in published recordings. ?q= (3 to 100 characters). */
export const GET = safe(async (req: Request) => {
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 100);
  const hits = q.length < 3 ? [] : await searchRecordings(q);
  return NextResponse.json({ hits }, { headers: { "Cache-Control": "private, max-age=60" } });
});
