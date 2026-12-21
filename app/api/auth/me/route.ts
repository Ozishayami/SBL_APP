import { NextResponse } from "next/server";
import { sessionFrom } from "@/lib/auth/session";

export async function GET(req: Request) {
  const s = await sessionFrom(req);
  if (!s) return NextResponse.json({ user: null }, { status: 401, headers: { "Cache-Control": "no-store" } });
  return NextResponse.json({ user: { id: s.uid, username: s.u, name: s.n, role: s.r } }, { headers: { "Cache-Control": "no-store" } });
}
