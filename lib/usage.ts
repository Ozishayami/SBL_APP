/**
 * What this phone listened to and which slides it showed, sent to the server every few minutes so
 * organisers can see how a session was used. Real audio only: nothing is counted for sample playback.
 */
import type { UsageIn } from "./attendance";

type Tally = { live: number; replay: number; slides: Set<number> };
const waiting = new Map<string, Tally>();
let listening: string | null = null; // session playing live audio right now
let sentAt = 0, sending = false, timer: ReturnType<typeof setTimeout> | undefined;
const EVERY = 3 * 60_000;
const tallyOf = (id: string) => { let t = waiting.get(id); if (!t) waiting.set(id, t = { live: 0, replay: 0, slides: new Set() }); return t; };

/** Real seconds listened between two audio ticks: skipping forward or a stalled stream doesn't count. */
export const heard = (wallMs: number, audioSec: number, rate: number) => audioSec > 0 && wallMs > 0 ? Math.min(wallMs / 1000, audioSec / (rate || 1), 120) : 0;

async function send() {
  clearTimeout(timer); timer = undefined;
  if (sending) { later(5_000); return; }
  if (listening) tallyOf(listening);
  const batch = [...waiting];
  if (!batch.length) return;
  waiting.clear(); sentAt = Date.now(); sending = true;
  const items: UsageIn[] = batch.map(([sessionId, t]) => ({ sessionId, live: Math.round(t.live), replay: Math.round(t.replay), slides: [...t.slides], listening: sessionId === listening }));
  const ok = await fetch("/api/activity", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items }), keepalive: true }).then(r => r.ok, () => false);
  sending = false;
  if (ok) return;
  for (const [id, t] of batch) { const n = tallyOf(id); n.live += t.live; n.replay += t.replay; t.slides.forEach(s => n.slides.add(s)); }
  later(EVERY);
}
function later(ms: number) { timer ??= setTimeout(send, ms); }

export function countListening(sessionId: string, kind: "live" | "recording", seconds: number) {
  if (!seconds) return;
  tallyOf(sessionId)[kind === "live" ? "live" : "replay"] += seconds;
  const now = kind === "live" ? sessionId : null;
  if (now !== listening) { listening = now; later(5_000); } // show up as listening within seconds
  else if (Date.now() - sentAt > EVERY) later(5_000);
}
export function stoppedListening() { if (!listening && !waiting.size) return; listening = null; void send(); }
export function sawSlide(sessionId: string, index: number) { tallyOf(sessionId).slides.add(index); later(10_000); }
/** The app is going to the background: send now in case it's closed there. */
export function flushUsage() { if (waiting.size) void send(); }
