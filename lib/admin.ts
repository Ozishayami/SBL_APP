import "server-only";
import { timingSafeEqual } from "node:crypto";
import { sessionFrom, type Session } from "@/lib/auth/session";

/** Signed-in session for this request, or null. */
export const currentSession = (req: Request): Promise<Session | null> => sessionFrom(req);

/**
 * Organiser check: a signed-in organiser (cookie), or, for scripts,
 * Authorization: Bearer <ADMIN_TOKEN> when ADMIN_TOKEN is set.
 */
export async function isOrganiser(req: Request): Promise<boolean> {
  const s = await sessionFrom(req);
  if (s?.r === "organiser") return true;
  const token = process.env.ADMIN_TOKEN;
  const given = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!token || !given) return false;
  const a = Buffer.from(token), b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Organisers, or a member listed as a speaker on this session. */
export async function canPresent(req: Request, speakerIds: string[]): Promise<boolean> {
  if (await isOrganiser(req)) return true;
  const s = await sessionFrom(req);
  return Boolean(s && speakerIds.includes(s.uid));
}
