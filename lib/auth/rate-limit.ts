import "server-only";

/**
 * Best-effort sign-in throttle: 10 failed attempts per username+IP per 15 min.
 * Kept in server memory, so each server instance counts separately.
 */
const WINDOW = 15 * 60 * 1000, MAX = 10;
const fails = new Map<string, { n: number; until: number }>();

export function blocked(key: string): boolean {
  const f = fails.get(key);
  if (!f) return false;
  if (f.until < Date.now()) { fails.delete(key); return false; }
  return f.n >= MAX;
}
export function recordFail(key: string) {
  const f = fails.get(key);
  if (!f || f.until < Date.now()) fails.set(key, { n: 1, until: Date.now() + WINDOW });
  else f.n++;
  if (fails.size > 5000) for (const [k, v] of fails) if (v.until < Date.now()) fails.delete(k);
}
export const clearFails = (key: string) => fails.delete(key);
