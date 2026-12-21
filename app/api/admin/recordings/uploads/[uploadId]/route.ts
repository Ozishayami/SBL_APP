import { NextResponse } from "next/server";
import { isOrganiser } from "@/lib/admin";
import { getAsset, getUpload } from "@/lib/mux";
import { upsertFromAsset } from "@/lib/recordings-store";
import { safe } from "@/lib/interact/http";

type Ctx = { params: Promise<{ uploadId: string }> };

/** State of an upload; once Mux has made the asset, the recording row (linked to its session). */
export const GET = safe(async (req: Request, { params }: Ctx) => {
  if (!(await isOrganiser(req))) return NextResponse.json({ error: "Organisers only." }, { status: 403 });
  const { uploadId } = await params;
  if (!/^[\w-]{1,80}$/.test(uploadId)) return NextResponse.json({ error: "Unknown upload." }, { status: 404 });
  const up = await getUpload(uploadId);
  const recording = up.status === "asset_created" && up.asset_id ? await upsertFromAsset(await getAsset(up.asset_id)) : null;
  return NextResponse.json({ status: up.status, error: up.error?.message ?? null, recording }, { headers: { "Cache-Control": "no-store" } });
});
