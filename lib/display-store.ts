import "server-only";
import { appwriteEnabled, getRow, rowId, upsertRow, type Row } from "@/lib/appwrite";

/**
 * What the venue screen shows for a session, set by an organiser and read by
 * the projector page and by members' phones (slides follow the presenter).
 * Stored in app_settings row "display_<sessionId>".
 */
export type DisplayMode = "slides" | "qa" | "quiz" | "poll" | "blank";
export type DisplayState = { mode: DisplayMode; slide: number; updatedMs: number };
export const MODES: DisplayMode[] = ["slides", "qa", "quiz", "poll", "blank"];

const DEFAULT: DisplayState = { mode: "slides", slide: 0, updatedMs: 0 };
const mem = new Map<string, DisplayState>();
const cache = new Map<string, { at: number; v: DisplayState }>();
// Appwrite row ids are at most 36 characters. Longer keys are hashed: cutting them would drop the
// unique end of the session id, and two sessions with similar titles would share one screen.
export const displayKey = (sessionId: string) => { const k = `display_${sessionId}`; return k.length <= 36 ? k : rowId("display", sessionId); };

export async function getDisplay(sessionId: string): Promise<DisplayState> {
  if (!appwriteEnabled()) return mem.get(sessionId) ?? DEFAULT;
  const c = cache.get(sessionId);
  if (c && Date.now() - c.at < 700) return c.v;
  const row = await getRow<Row & { value: string }>("app_settings", displayKey(sessionId));
  const v = row ? { ...DEFAULT, ...JSON.parse(row.value) as Partial<DisplayState> } : DEFAULT;
  cache.set(sessionId, { at: Date.now(), v });
  return v;
}

export async function setDisplay(sessionId: string, patch: { mode?: DisplayMode; slide?: number }, slideCount: number): Promise<DisplayState> {
  const cur = await getDisplay(sessionId);
  const next: DisplayState = {
    mode: patch.mode && MODES.includes(patch.mode) ? patch.mode : cur.mode,
    slide: patch.slide === undefined || !Number.isFinite(patch.slide) ? Math.min(cur.slide, Math.max(0, slideCount - 1)) : Math.max(0, Math.min(Math.floor(patch.slide), Math.max(0, slideCount - 1))),
    updatedMs: Date.now(),
  };
  if (appwriteEnabled()) await upsertRow("app_settings", displayKey(sessionId), { value: JSON.stringify(next), updated_ms: next.updatedMs });
  else mem.set(sessionId, next);
  cache.set(sessionId, { at: Date.now(), v: next });
  return next;
}
