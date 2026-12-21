/**
 * Deepgram adapter: maps Deepgram's pre-recorded and live (streaming) responses
 * into the provider-independent transcript model. Nothing outside lib/transcript
 * should know Deepgram's format, so the provider can be swapped later.
 */
import type { Segment, TranscriptEvent, Word } from "./model";
import { wordsToSegments } from "./model";

export const DEEPGRAM_MODEL = "nova-3";

/** Query options shared by pre-recorded and live requests. */
export function deepgramParams(extra: Record<string, string> = {}) {
  return new URLSearchParams({
    model: DEEPGRAM_MODEL,
    language: "en",
    smart_format: "true",
    punctuate: "true",
    diarize: "true",
    ...extra,
  });
}

/** Live streaming URL for raw 16 kHz mono PCM audio. */
export const deepgramLiveUrl = () =>
  `wss://api.deepgram.com/v1/listen?${deepgramParams({
    encoding: "linear16",
    sample_rate: "16000",
    channels: "1",
    interim_results: "true",
    endpointing: "300",
    utterance_end_ms: "1500",
  })}`;

/** Live URL for a browser streaming MediaRecorder output (WebM/Opus or MP4): container is auto-detected. */
export const deepgramBrowserUrl = () =>
  `wss://api.deepgram.com/v1/listen?${deepgramParams({ interim_results: "true", endpointing: "300", utterance_end_ms: "1500" })}`;

type DgWord = { word: string; punctuated_word?: string; start: number; end: number; confidence?: number; speaker?: number };

const mapWord = (w: DgWord, offset = 0): Word => ({
  text: w.punctuated_word ?? w.word,
  start: +(w.start + offset).toFixed(3),
  end: +(w.end + offset).toFixed(3),
  speaker: typeof w.speaker === "number" ? w.speaker : null,
  confidence: w.confidence,
});

/** Pre-recorded response → final segments. */
export function fromPrerecorded(json: unknown, idPrefix = "s"): Segment[] {
  const words = (json as { results?: { channels?: { alternatives?: { words?: DgWord[] }[] }[] } })
    ?.results?.channels?.[0]?.alternatives?.[0]?.words ?? [];
  return wordsToSegments(words.map(w => mapWord(w)), idPrefix);
}

/** Transcribe a hosted audio file (e.g. a Mux recording's audio URL). Server only. */
export async function transcribeUrl(url: string, apiKey: string): Promise<Segment[]> {
  // DEEPGRAM_API_BASE exists only for automated tests against a stand-in server.
  const base = process.env.DEEPGRAM_API_BASE || "https://api.deepgram.com";
  const res = await fetch(`${base}/v1/listen?${deepgramParams()}`, {
    method: "POST",
    headers: { Authorization: `Token ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  });
  if (!res.ok) throw new Error(`Deepgram ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return fromPrerecorded(await res.json());
}

/**
 * Turns Deepgram live messages into insert/update/delete events.
 * Interim results update one open segment; a final result closes it.
 * A final that contains several speakers is split into one segment per speaker.
 */
export class DeepgramLiveMapper {
  private n = 0;
  private open: string | null = null;
  private openIds: string[] = []; // ids written for the open utterance
  constructor(private offset = 0, private prefix = "L") {}

  handle(msg: unknown): TranscriptEvent[] {
    const m = msg as { type?: string; is_final?: boolean; channel?: { alternatives?: { words?: DgWord[] }[] } };
    if (m.type !== "Results") return [];
    const words = (m.channel?.alternatives?.[0]?.words ?? []).map(w => mapWord(w, this.offset));
    const events: TranscriptEvent[] = [];

    if (!words.length) {
      // Provider retracted the interim text.
      if (m.is_final && this.open) { events.push({ op: "delete", id: this.open }); this.reset(); }
      return events;
    }

    if (!this.open) { this.open = `${this.prefix}${this.n++}`; this.openIds = []; }

    if (!m.is_final) {
      const seg = this.segment(this.open, words, false);
      events.push({ op: this.openIds.includes(this.open) ? "update" : "insert", segment: seg });
      if (!this.openIds.includes(this.open)) this.openIds.push(this.open);
      return events;
    }

    // Final: split by speaker; the first part reuses the open id.
    const parts: Word[][] = [];
    for (const w of words) {
      const last = parts[parts.length - 1];
      if (last && last[0].speaker === w.speaker) last.push(w); else parts.push([w]);
    }
    parts.forEach((p, i) => {
      const id = i === 0 ? this.open! : `${this.open}.${i}`;
      events.push({ op: this.openIds.includes(id) ? "update" : "insert", segment: this.segment(id, p, true) });
    });
    this.reset();
    return events;
  }

  private segment(id: string, words: Word[], final: boolean): Segment {
    const counts = new Map<number | null, number>();
    for (const w of words) counts.set(w.speaker, (counts.get(w.speaker) ?? 0) + 1);
    const speaker = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
    return { id, speaker, start: words[0].start, end: words[words.length - 1].end, words, final };
  }

  private reset() { this.open = null; this.openIds = []; }
}
