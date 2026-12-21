import { NextResponse } from "next/server";
import { loadProgramme } from "@/lib/programme-store";
import { safe } from "@/lib/interact/http";

/** The current programme for signed-in members (the layout embeds it on page load). ?fresh=1 skips the 10 s cache. */
export const GET = safe(async (req: Request) => {
  const fresh = new URL(req.url).searchParams.has("fresh");
  return NextResponse.json(await loadProgramme(fresh), { headers: { "Cache-Control": "no-store" } });
});
