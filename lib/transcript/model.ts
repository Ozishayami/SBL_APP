/**
 * Provider-independent transcript model.
 *
 * Every transcription provider (Deepgram today, OpenAI or others later) is mapped
 * into this shape by an adapter. Live transcripts travel as JSON Lines: one
 * TranscriptEvent per line. Interim (not yet final) text is sent as `insert`,
 * refined with `update`, and removed with `delete` if the provider retracts it.
 * The app only ever reads these events, never a provider's raw format.
 */

export type Word = {
  text: string;        // punctuated word as displayed
  start: number;       // seconds from start of the session audio
  end: number;
  speaker: number | null; // provider speaker index, null if unknown
  confidence?: number;
};

export type Segment = {
  id: string;
  speaker: number | null;
  start: number;
  end: number;
  words: Word[];
  final: boolean;
};

export type TranscriptEvent =
  | { op: "insert"; segment: Segment }
  | { op: "update"; segment: Segment }
  | { op: "delete"; id: string }
  | { op: "end"; at: number };

export type Paragraph = { speaker: number | null; start: number; end: number; words: Word[]; final: boolean };

/** Ordered segment store built by replaying events. */
export class TranscriptState {
  private segments = new Map<string, Segment>();
  ended = false;

  apply(ev: TranscriptEvent): void {
    switch (ev.op) {
      case "insert":
      case "update":
        this.segments.set(ev.segment.id, ev.segment);
        break;
      case "delete":
        this.segments.delete(ev.id);
        break;
      case "end":
        this.ended = true;
        break;
    }
  }

  applyAll(events: Iterable<TranscriptEvent>): this {
    for (const e of events) this.apply(e);
    return this;
  }

  list(): Segment[] {
    return [...this.segments.values()].sort((a, b) => a.start - b.start);
  }
}

/**
 * Group segments into readable paragraphs: a new paragraph starts when the
 * speaker changes, after a long pause, or when a paragraph grows too long.
 */
export function toParagraphs(segments: Segment[], opts: { pause?: number; maxWords?: number; bySpeaker?: boolean } = {}): Paragraph[] {
  // bySpeaker false = "flowing" text: speaker changes don't break paragraphs and
  // paragraphs carry no speaker (used live, while speakers are still unreliable).
  const bySpeaker = opts.bySpeaker ?? true;
  const pause = opts.pause ?? 2;
  const maxWords = opts.maxWords ?? (bySpeaker ? 90 : 60);
  const out: Paragraph[] = [];
  for (const seg of segments) {
    if (!seg.words.length) continue;
    const last = out[out.length - 1];
    const sameSpeaker = last && (!bySpeaker || last.speaker === seg.speaker);
    const shortGap = last && seg.start - last.end < pause;
    const roomLeft = last && last.words.length + seg.words.length <= maxWords;
    if (last && sameSpeaker && shortGap && roomLeft) {
      last.words.push(...seg.words);
      last.end = seg.end;
      last.final = last.final && seg.final;
    } else {
      out.push({ speaker: bySpeaker ? seg.speaker : null, start: seg.start, end: seg.end, words: [...seg.words], final: seg.final });
    }
  }
  return out;
}

/** Split a final word list into segments at speaker changes and pauses. */
export function wordsToSegments(words: Word[], idPrefix = "s", pause = 0.8): Segment[] {
  const out: Segment[] = [];
  for (const w of words) {
    const cur = out[out.length - 1];
    if (cur && cur.speaker === w.speaker && w.start - cur.end < pause) {
      cur.words.push(w);
      cur.end = w.end;
    } else {
      out.push({ id: `${idPrefix}${out.length}`, speaker: w.speaker, start: w.start, end: w.end, words: [w], final: true });
    }
  }
  return out;
}

const vttTime = (sec: number) => {
  const ms = Math.max(0, Math.round(sec * 1000));
  const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000), s = Math.floor((ms % 60000) / 1000);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(ms % 1000).padStart(3, "0")}`;
};

/**
 * WebVTT subtitles from final segments. Cues are cut at ~maxChars characters,
 * maxDuration seconds, or a speaker change; at most two lines per cue.
 */
export function toWebVTT(segments: Segment[], opts: { maxChars?: number; maxDuration?: number; speakerName?: (i: number | null) => string | null } = {}): string {
  const maxChars = opts.maxChars ?? 84;
  const maxDuration = opts.maxDuration ?? 6;
  const cues: { start: number; end: number; speaker: number | null; text: string }[] = [];
  for (const seg of segments.filter(s => s.final)) {
    let cur: (typeof cues)[number] | null = null;
    for (const w of seg.words) {
      const tooLong = cur && (cur.text.length + 1 + w.text.length > maxChars || w.end - cur.start > maxDuration);
      if (!cur || tooLong) {
        cur = { start: w.start, end: w.end, speaker: seg.speaker, text: w.text };
        cues.push(cur);
      } else {
        cur.text += ` ${w.text}`;
        cur.end = w.end;
      }
    }
  }
  const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); // "R&D", "a < b" are markup in WebVTT
  const wrap = (t: string) => {
    if (t.length <= 42) return t;
    const mid = t.lastIndexOf(" ", Math.ceil(t.length / 2));
    return mid > 0 ? `${t.slice(0, mid)}\n${t.slice(mid + 1)}` : t;
  };
  const body = cues.map((c, i) => {
    const name = opts.speakerName?.(c.speaker);
    const text = name ? `<v ${esc(name)}>${esc(wrap(c.text))}` : esc(wrap(c.text));
    return `${i + 1}\n${vttTime(c.start)} --> ${vttTime(c.end)}\n${text}`;
  });
  return `WEBVTT\n\n${body.join("\n\n")}\n`;
}

export const toJsonl = (events: TranscriptEvent[]) => events.map(e => JSON.stringify(e)).join("\n") + "\n";
export const parseJsonl = (text: string): TranscriptEvent[] =>
  text.split("\n").filter(l => l.trim()).map(l => JSON.parse(l) as TranscriptEvent);

export const plainText = (p: Paragraph | Segment) => p.words.map(w => w.text).join(" ");

/** Case-insensitive search across paragraphs; returns [paragraphIndex, wordIndex] hits. */
export function search(paragraphs: Paragraph[], query: string): [number, number][] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const hits: [number, number][] = [];
  paragraphs.forEach((p, i) => p.words.forEach((w, j) => { if (w.text.toLowerCase().includes(q)) hits.push([i, j]); }));
  return hits;
}

/**
 * Find a word or phrase. Each hit is [paragraph, first word, word count].
 * Case and punctuation are ignored; a phrase must sit inside one paragraph.
 */
export function findPhrase(paragraphs: Paragraph[], query: string): [number, number, number][] {
  const norm = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}']+/gu, "");
  const tokens = query.trim().split(/\s+/).map(norm).filter(Boolean);
  if (!tokens.length) return [];
  const hits: [number, number, number][] = [];
  paragraphs.forEach((p, i) => {
    const words = p.words.map(w => norm(w.text));
    for (let j = 0; j + tokens.length <= words.length; j++) {
      const ok = tokens.every((t, k) => {
        const w = words[j + k]!;
        if (tokens.length === 1) return w.includes(t);
        return k === 0 ? w.endsWith(t) : k === tokens.length - 1 ? w.startsWith(t) : w === t;
      });
      if (ok) hits.push([i, j, tokens.length]);
    }
  });
  return hits;
}

/**
 * Compact storage form for final transcripts: about a third of the JSON size.
 * [version, [[speaker, [[text, start, end], ...]], ...]] with times in centiseconds.
 */
type Packed = [1, [number | null, [string, number, number][]][]];
export function packSegments(segments: Segment[]): string {
  const cs = (s: number) => Math.round(s * 100);
  const packed: Packed = [1, segments.map(sg => [sg.speaker, sg.words.map(w => [w.text, cs(w.start), cs(w.end)] as [string, number, number])])];
  return JSON.stringify(packed);
}
export function unpackSegments(text: string, idPrefix = "r"): Segment[] {
  const [v, segs] = JSON.parse(text) as Packed;
  if (v !== 1) throw new Error("Unknown transcript format");
  return segs.filter(([, ws]) => ws.length).map(([speaker, ws], i) => {
    const words = ws.map(([t, s, e]) => ({ text: t, start: s / 100, end: e / 100, speaker }));
    return { id: `${idPrefix}${i}`, speaker, start: words[0].start, end: words[words.length - 1].end, words, final: true };
  });
}
