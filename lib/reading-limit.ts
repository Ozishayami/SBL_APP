import "server-only";
import { appwriteEnabled, getRow, rowId, upsertRow, type Row } from "@/lib/appwrite";

/**
 * Stops one account collecting the library with a script. Opening the same transcript
 * again is free; what counts is how many different ones an account opens.
 * Kept in app_settings so it holds across servers.
 */
export const READS = { hour: 20, day: 60 };
const HOUR = 3_600_000, DAY = 24 * HOUR;
type Reads = Record<string, number>; // recording id -> when it was first opened today

/** Whether this account may open the transcript now, and its reads including this one. */
export function admit(reads: Reads, id: string, now: number): { ok: boolean; reads: Reads } {
  const recent = Object.fromEntries(Object.entries(reads).filter(([, at]) => now - at < DAY));
  if (id in recent) return { ok: true, reads: recent };
  const times = Object.values(recent);
  if (times.length >= READS.day || times.filter(at => now - at < HOUR).length >= READS.hour) return { ok: false, reads: recent };
  return { ok: true, reads: { ...recent, [id]: now } };
}

const mem = new Map<string, Reads>();
const queue = new Map<string, Promise<unknown>>(); // one at a time per account, so parallel requests all count

async function check(uid: string, id: string): Promise<boolean> {
  const key = rowId("reads", uid), stored = appwriteEnabled();
  const row = stored ? await getRow<Row & { value: string }>("app_settings", key) : null;
  const before: Reads = stored ? (row ? JSON.parse(row.value) as Reads : {}) : mem.get(key) ?? {};
  const { ok, reads } = admit(before, id, Date.now());
  if (ok && !(id in before && id in reads && before[id] === reads[id])) {
    if (stored) await upsertRow("app_settings", key, { value: JSON.stringify(reads), updated_ms: Date.now() });
    else mem.set(key, reads);
  }
  return ok;
}

export function mayRead(uid: string, id: string): Promise<boolean> {
  const next = (queue.get(uid) ?? Promise.resolve()).catch(() => null).then(() => check(uid, id));
  queue.set(uid, next);
  const done = () => { if (queue.get(uid) === next) queue.delete(uid); };
  next.then(done, done);
  return next;
}

const searches = new Map<string, number[]>();
/** At most 40 searches a minute per account (on this server). */
export function maySearch(uid: string, now = Date.now()): boolean {
  const recent = (searches.get(uid) ?? []).filter(t => now - t < 60_000);
  if (recent.length >= 40) return false;
  if (searches.size > 5000) searches.clear();
  searches.set(uid, [...recent, now]);
  return true;
}
