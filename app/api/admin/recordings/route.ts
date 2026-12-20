import { NextResponse } from "next/server";
import { isOrganiser } from "@/lib/admin";
import { listRecordings, syncFromMux } from "@/lib/recordings-store";
import { safe } from "@/lib/interact/http";

const noStore = { headers: { "Cache-Control": "no-store" } };
const deny = () => NextResponse.json({ error: "Organisers only." }, { status: 403 });

export const GET = safe(async (req: Request) => {
  if (!(await isOrganiser(req))) return deny();
  return NextResponse.json({ recordings: await listRecordings({ includeHidden: true }) }, noStore);
});

/** { action: "sync" }: pull in recordings the webhook missed. */
export const POST = safe(async (req: Request) => {
  if (!(await isOrganiser(req))) return deny();
  const b = await req.json().catch(() => ({})) as { action?: string };
  if (b.action !== "sync") return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  const found = await syncFromMux();
  return NextResponse.json({ found, recordings: await listRecordings({ includeHidden: true }) }, noStore);
});
