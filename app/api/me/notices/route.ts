import { NextResponse } from "next/server";
import { sessionFrom } from "@/lib/auth/session";
import { getMember, updateMember } from "@/lib/auth/members";
import { safe } from "@/lib/interact/http";
import { allNotices, noticesFor } from "@/lib/notices";

export const dynamic = "force-dynamic";
const reply = (data: object, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });

/** New events, recordings and transcripts from the bodies the signed-in person follows. */
export const GET = safe(async (req: Request) => {
  const s = await sessionFrom(req);
  if (!s) return reply({ error: "Sign in first." }, 401);
  const [all, m] = await Promise.all([allNotices(), getMember(s.uid)]);
  return reply({ items: noticesFor(all, m?.profile ?? {}) });
});

/** They have opened Notifications: everything up to `at` (the newest one shown) is read. */
export const PUT = safe(async (req: Request) => {
  const s = await sessionFrom(req);
  if (!s) return reply({ error: "Sign in first." }, 401);
  const { at } = await req.json().catch(() => ({})) as { at?: unknown };
  if (typeof at !== "number" || !(at > 0) || at > Date.now()) return reply({ error: "Invalid request." }, 400);
  const before = (await getMember(s.uid))?.profile.noticesSeenMs ?? 0;
  if (at > before) await updateMember(s.uid, { profile: { noticesSeenMs: at } });
  return reply({ ok: true });
});
