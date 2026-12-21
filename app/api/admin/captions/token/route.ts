import { NextResponse } from "next/server";
import { isOrganiser } from "@/lib/admin";
import { safe } from "@/lib/interact/http";

/**
 * Organisers: a short-lived Deepgram token for the venue captions page, so the
 * browser streams audio to Deepgram without ever holding the real API key.
 * The token only has to be valid when the connection opens.
 */
export const POST = safe(async (req: Request) => {
  if (!(await isOrganiser(req))) return NextResponse.json({ error: "Organisers only." }, { status: 403 });
  const key = process.env.DEEPGRAM_API_KEY;
  if (!key) return NextResponse.json({ error: "Captions aren't set up: DEEPGRAM_API_KEY is missing on the server." }, { status: 503 });
  const r = await fetch("https://api.deepgram.com/v1/auth/grant", {
    method: "POST", cache: "no-store",
    headers: { Authorization: `Token ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ ttl_seconds: 60 }),
  });
  if (r.status === 403) return NextResponse.json({ error: "The Deepgram key can't create temporary tokens. In Deepgram, create a key with the Member role (or higher) and put it in DEEPGRAM_API_KEY." }, { status: 503 });
  if (!r.ok) return NextResponse.json({ error: `Deepgram refused (${r.status}). Try again.` }, { status: 502 });
  const j = await r.json() as { access_token: string; expires_in: number };
  return NextResponse.json({ token: j.access_token, expiresIn: j.expires_in }, { headers: { "Cache-Control": "no-store" } });
});
