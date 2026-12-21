"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/components/interact";

export type DisplayMode = "slides" | "qa" | "quiz" | "poll" | "blank";
export const MODE_ORDER: DisplayMode[] = ["slides", "qa", "quiz", "poll", "blank"];
export type DisplayState = { mode: DisplayMode; slide: number; updatedMs: number };
export const MODE_LABELS: Record<DisplayMode, string> = { slides: "Slides", qa: "Q&A", quiz: "Quiz", poll: "Poll", blank: "Holding screen" };

/** Venue-screen state for a session, polled; `set` is for organisers. */
export function useDisplay(sessionId: string | undefined, everyMs = 1000) {
  const [state, setState] = useState<DisplayState | null>(null);
  useEffect(() => {
    if (!sessionId) return;
    let stop = false;
    const poll = () => api<DisplayState>(`/api/sessions/${sessionId}/display`).then(r => { if (r.ok && !stop) setState(s => s && s.updatedMs > r.data.updatedMs ? s : r.data); });
    poll();
    const t = setInterval(() => { if (!document.hidden) poll(); }, everyMs);
    return () => { stop = true; clearInterval(t); };
  }, [sessionId, everyMs]);

  const set = useCallback(async (patch: { mode?: DisplayMode; slide?: number }) => {
    if (!sessionId) return;
    setState(s => s && { ...s, ...patch, updatedMs: Date.now() }); // instant on this screen
    const r = await api<DisplayState>(`/api/sessions/${sessionId}/display`, { method: "PUT", body: JSON.stringify(patch) });
    if (r.ok) setState(r.data);
  }, [sessionId]);

  return { state, set };
}
