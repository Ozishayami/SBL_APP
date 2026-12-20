import { NextResponse } from "next/server";
import { isOrganiser } from "@/lib/admin";
import type { ModAction } from "@/lib/interact/qa";
import { qaModerate } from "@/lib/interact/store";
import { safe } from "@/lib/interact/http";

type Ctx = { params: Promise<{ id: string; qid: string }> };
const ACTIONS: ModAction[] = ["approve", "hide", "answered", "reopen", "pin", "unpin"];

/** Organiser moderation: { action: approve | hide | answered | reopen | pin | unpin } */
export const PATCH = safe(async (req: Request, { params }: Ctx) => {
  if (!isOrganiser(req)) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  const { id, qid } = await params;
  const { action } = await req.json().catch(() => ({})) as { action?: ModAction };
  if (!action || !ACTIONS.includes(action)) return NextResponse.json({ error: "invalid action" }, { status: 400 });
  const q = await qaModerate(id, qid, action);
  if (!q) return NextResponse.json({ error: "unknown question" }, { status: 404 });
  return NextResponse.json({ ok: true, status: q.status, pinned: q.pinned });
});
