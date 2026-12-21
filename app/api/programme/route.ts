import { NextResponse } from "next/server";
import { forViewer, loadProgramme } from "@/lib/programme-store";
import { sessionFrom } from "@/lib/auth/session";
import { safe } from "@/lib/interact/http";

/** The current programme for signed-in members (the layout embeds it on page load). ?fresh=1 skips the 10 s cache.
 *  Draft events are left out unless the viewer is an organiser. */
export const GET = safe(async (req: Request) => {
  const fresh = new URL(req.url).searchParams.has("fresh");
  const s = await sessionFrom(req);
  return NextResponse.json(forViewer(await loadProgramme(fresh), s?.r === "organiser"), { headers: { "Cache-Control": "no-store" } });
});
