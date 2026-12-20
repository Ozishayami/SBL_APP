import "server-only";
import { timingSafeEqual } from "node:crypto";

/** Organiser check until organiser sign-in exists: Authorization: Bearer <ADMIN_TOKEN>. */
export function isOrganiser(req: Request): boolean {
  const token = process.env.ADMIN_TOKEN;
  const given = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!token || !given) return false;
  const a = Buffer.from(token), b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}
