"use client";

import { useEffect, useState } from "react";
import { isSampleProgramme, sampleSegments } from "@/lib/data";
import type { Segment } from "@/lib/transcript/model";
import { isReal, type Track } from "./player";

export type TranscriptSource = {
  segments: Segment[];
  sample: boolean;      // sample text (design preview), not a real transcript
  status: "loading" | "none" | "pending" | "ready" | "failed" | "limited";
};

const cache = new Map<string, Segment[]>();
const NOTHING: TranscriptSource = { segments: [], sample: false, status: "none" };

/**
 * Transcript for a track: the stored Deepgram transcript for real recordings,
 * sample text while the sample programme is showing. A real session without a transcript gets nothing:
 * members must never see made-up text under a real speaker's name.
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
    fetch(`/api/recordings/${id}/transcript`).then(r => r.ok ? r.json() : r.status === 429 ? { status: "limited", segments: null } : null).then((j: { status: TranscriptSource["status"]; segments: Segment[] | null } | null) => {
      if (!live) return;
      if (j?.segments?.length) cache.set(id, j.segments);
      setState({ segments: j?.segments ?? [], sample: false, status: j?.status ?? "failed" });
    }).catch(() => { if (live) setState({ segments: [], sample: false, status: "failed" }); });
    return () => { live = false; };
  }, [id]);

  if (!real) return isSampleProgramme ? { segments: sampleSegments, sample: true, status: "ready" } : NOTHING;
  return state;
}
