import type { Segment, TranscriptEvent } from "./model";
import { TranscriptState } from "./model";

export type TimedEvent = { at: number; event: TranscriptEvent };

/**
 * Turn final segments into the event stream a live provider would emit:
 * growing interim text every few words, then the final version.
 * Used to preview live captions before a real broadcast is connected.
 */
export function buildReplay(segments: Segment[], step = 3): TimedEvent[] {
  const out: TimedEvent[] = [];
  for (const seg of segments) {
    for (let n = step; n < seg.words.length; n += step) {
      const words = seg.words.slice(0, n);
      out.push({ at: words[words.length - 1].end, event: { op: n === step ? "insert" : "update", segment: { ...seg, words, end: words[words.length - 1].end, final: false } } });
    }
    out.push({ at: seg.end + 0.2, event: { op: seg.words.length > step ? "update" : "insert", segment: seg } });
  }
  return out.sort((a, b) => a.at - b.at);
}

/** Transcript as it would look at time t. */
export function stateAt(replay: TimedEvent[], t: number): Segment[] {
  const st = new TranscriptState();
  for (const e of replay) { if (e.at > t) break; st.apply(e.event); }
  return st.list();
}
