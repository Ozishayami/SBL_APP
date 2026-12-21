"use client";

import { useEffect, useMemo, useState } from "react";
import { getSpeaker } from "@/lib/data";
import type { Segment } from "@/lib/transcript/model";
import { applyLabels, emptyLabels, type SpeakerLabels, type Who } from "@/lib/transcript/labels";

const presenterName = (id: string) => getSpeaker(id)?.name;

/** Fetch a session's organiser labels; poll while live so corrections appear for everyone. */
export function useSpeakerLabels(sessionId: string | undefined, pollMs = 0) {
  const [labels, setLabels] = useState<SpeakerLabels>(emptyLabels());
  const [persistent, setPersistent] = useState(true);
  useEffect(() => {
    if (!sessionId) return;
    let stop = false;
    const load = () => fetch(`/api/sessions/${sessionId}/speakers`, { cache: "no-store" })
      .then(r => r.ok ? r.json() : null)
      .then(j => { if (j && !stop) { setLabels(j.labels); setPersistent(j.persistent); } })
      .catch(() => {});
    load();
    const t = pollMs ? setInterval(load, pollMs) : undefined;
    return () => { stop = true; if (t) clearInterval(t); };
  }, [sessionId, pollMs]);
  return { labels, setLabels, persistent };
}

/** Segments regrouped by real identity, plus a display lookup. */
export function useLabelledSegments(segments: Segment[], labels: SpeakerLabels) {
  return useMemo(() => applyLabels(segments, labels, presenterName), [segments, labels]);
}

export type SpeakerDisplay = { name: string; initials: string; hue: number; role: string; confirmed: boolean; photo?: string };

export function displayFor(who: Who | undefined): SpeakerDisplay {
  if (!who) return { name: "Unknown speaker", initials: "?", hue: 220, role: "", confirmed: false };
  const p = who.presenterId ? getSpeaker(who.presenterId) : undefined;
  if (p) return { name: p.name, initials: p.initials, hue: p.hue, role: p.role, confirmed: true, ...(p.photo ? { photo: p.photo } : {}) };
  const initials = who.name.split(/\s+/).map(x => x[0]).join("").slice(0, 2).toUpperCase() || "?";
  return { name: who.name, initials, hue: who.confirmed ? 180 : 220, role: who.confirmed ? "" : "Unconfirmed", confirmed: who.confirmed };
}

export { presenterName };
