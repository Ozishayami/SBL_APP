/** Where the listener got to in each recording. Kept on this device, like bookmarks. */
export type Progress = Record<string, { pos: number; at: number }>;
export const PROGRESS_KEY = "sbl-progress-v1";
const MAX = 200;
const START = 5; // seconds before a recording counts as started
/** Finished: the last 30 seconds (or 2% of a short one) are usually applause and thanks. */
const done = (pos: number, duration: number) => duration > 0 && pos >= duration - Math.min(30, duration * 0.02);

export function parseProgress(raw: string | null): Progress {
  try {
    const v = JSON.parse(raw ?? "{}") as Progress;
    return Object.fromEntries(Object.entries(v ?? {}).filter(([, p]) => Number.isFinite(p?.pos) && Number.isFinite(p?.at)));
  } catch { return {}; }
}

/** Store a position. A finished recording is dropped, so it starts from the beginning next time. */
export function withPosition(all: Progress, id: string, pos: number, duration: number, now: number): Progress {
  if (pos < START) return all;
  const { [id]: _old, ...rest } = all;
  if (done(pos, duration)) return rest;
  return Object.fromEntries([[id, { pos: Math.floor(pos), at: now }] as const, ...Object.entries(rest)].sort((a, b) => b[1].at - a[1].at).slice(0, MAX));
}

export const readProgress = (): Progress => { try { return parseProgress(localStorage.getItem(PROGRESS_KEY)); } catch { return {}; } };
export function savePosition(id: string, pos: number, duration: number) {
  try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(withPosition(readProgress(), id, pos, duration, Date.now()))); } catch { /* storage blocked or full */ }
}
