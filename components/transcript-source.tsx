"use client";

import { useEffect, useState } from "react";
import { sampleSegments } from "@/lib/data";
import type { Segment } from "@/lib/transcript/model";
import { isReal, type Track } from "./player";

export type TranscriptSource = {
  segments: Segment[];
  sample: boolean;      // sample text (design preview), not a real transcript
  status: "loading" | "none" | "pending" | "ready" | "failed";
};

const cache = new Map<string, Segment[]>();

/**
 * Transcript for a track: the stored Deepgram transcript for real recordings,
 * sample text otherwise (sample recordings, and live until the live worker is connected).
 */
export function useTrackTranscript(track: Track | null): TranscriptSource {
  const real = isReal(track?.recording);
  const id = real ? track!.id : null;
  const [state, setState] = useState<TranscriptSource>(() => id && cache.has(id)
    ? { segments: cache.get(id)!, sample: false, status: "ready" }
    : { segments: [], sample: false, status: "loading" });

  useEffect(() => {
    if (!id) return;
    if (cache.has(id)) { setState({ segments: cache.get(id)!, sample: false, status: "ready" }); return; }
    let live = true;
    setState({ segments: [], sample: false, status: "loading" });
    fetch(`/api/recordings/${id}/transcript`).then(r => r.ok ? r.json() : null).then((j: { status: TranscriptSource["status"]; segments: Segment[] | null } | null) => {
      if (!live) return;
      if (j?.segments?.length) cache.set(id, j.segments);
      setState({ segments: j?.segments ?? [], sample: false, status: j?.status ?? "failed" });
    }).catch(() => { if (live) setState({ segments: [], sample: false, status: "failed" }); });
    return () => { live = false; };
  }, [id]);

  if (!real) return { segments: sampleSegments, sample: true, status: "ready" };
  return state;
}
