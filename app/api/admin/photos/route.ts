import { NextResponse } from "next/server";
import { isOrganiser } from "@/lib/admin";
import { storeUpload } from "@/lib/photo-route";
import { safe } from "@/lib/interact/http";

/** Staff: store an image (event banner, guest headshot). Body: raw bytes. Returns { f } to save on the record. */
export const POST = safe(async (req: Request) => {
  if (!(await isOrganiser(req))) return NextResponse.json({ error: "Organisers only." }, { status: 403 });
  const up = await storeUpload(req);
  return up instanceof NextResponse ? up : NextResponse.json(up);
});
