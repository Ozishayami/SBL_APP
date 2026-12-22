"use client";

import { useEffect, useRef, useState } from "react";
import type { Segment } from "@/lib/transcript/model";

/**
 * Live captions for a session (written by the venue captions page), polled
 * every 1.5 s. `active` once any caption has arrived.
 */
export function useLiveCaptions(sessionId: string | undefined) {
  const [segments, setSegments] = useState<Segment[]>([]);
  const map = useRef(new Map<string, Segment>());
  const since = useRef(0);

  useEffect(() => {
    map.current = new Map(); since.current = 0; setSegments([]);
    if (!sessionId) return;
    let stop = false;
    const poll = async () => {
      const r = await fetch(`/api/sessions/${sessionId}/captions?since=${since.current}`, { cache: "no-store" }).catch(() => null);
      if (!r?.ok || stop) return;
      const d = await r.json() as { segments: Segment[]; deleted: string[]; now: number };
      since.current = d.now;
      if (!d.segments.length && !d.deleted.length) return;
      if (d.deleted.includes("*")) map.current.clear(); // cleared by an organiser; what follows is newer
      for (const s of d.segments) map.current.set(s.id, s);
      for (const id of d.deleted) map.current.delete(id);
      setSegments([...map.current.values()].sort((a, b) => a.start - b.start));
    };
    poll();
    const t = setInterval(() => { if (!document.hidden) poll(); }, 1500);
    return () => { stop = true; clearInterval(t); };
  }, [sessionId]);

  const end = segments.length ? segments[segments.length - 1].end : 0;
  return { segments, active: segments.length > 0, end };
}
