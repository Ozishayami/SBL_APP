import { describe, expect, it } from "vitest";
import fixture from "./fixtures/deepgram-prerecorded.json";
import { DeepgramLiveMapper, fromPrerecorded } from "../lib/transcript/deepgram";
import { buildReplay, stateAt } from "../lib/transcript/replay";
import { TranscriptState, type Segment, parseJsonl, search, findPhrase, toJsonl, toParagraphs, toWebVTT, plainText, type TranscriptEvent } from "../lib/transcript/model";

const w = (word: string, start: number, speaker = 0) => ({ word: word.toLowerCase(), punctuated_word: word, start, end: start + 0.3, confidence: 0.9, speaker });
const results = (is_final: boolean, words: ReturnType<typeof w>[]) => ({ type: "Results", is_final, channel: { alternatives: [{ transcript: words.map(x => x.punctuated_word).join(" "), words }] } });

describe("Deepgram pre-recorded adapter (real Deepgram output)", () => {
  const segments = fromPrerecorded(fixture);
  it("keeps every word, in order, with timings", () => {
    const words = segments.flatMap(s => s.words);
    expect(words.length).toBe(fixture.results.channels[0].alternatives[0].words.length);
    expect(words[0].text).toBe("Good");
    for (let i = 1; i < words.length; i++) expect(words[i].start).toBeGreaterThanOrEqual(words[i - 1].start);
  });
  it("produces readable paragraphs", () => {
    const paras = toParagraphs(segments);
    expect(paras.length).toBeGreaterThan(0);
    expect(plainText(paras[0])).toMatch(/^Good morning/);
  });
  it("produces valid WebVTT", () => {
    const vtt = toWebVTT(segments, { speakerName: i => (i === null ? null : `Speaker ${i + 1}`) });
    expect(vtt.startsWith("WEBVTT\n\n1\n00:00:00.")).toBe(true);
    expect(vtt).toMatch(/\d{2}:\d{2}:\d{2}\.\d{3} --> \d{2}:\d{2}:\d{2}\.\d{3}/);
    for (const cue of vtt.split("\n\n").slice(1)) {
      const lines = cue.trim().split("\n").slice(2);
      expect(lines.length).toBeLessThanOrEqual(2);
    }
  });
  it("finds words with search", () => {
    expect(search(toParagraphs(segments), "governance").length).toBe(1);
  });
  it("finds phrases, ignoring case and punctuation", () => {
    const paras = toParagraphs(segments);
    expect(findPhrase(paras, "GOVERNANCE").length).toBe(1);
    const all = paras.flatMap(p => p.words.map(w => w.text)).join(" ");
    const m = all.match(/(\w+),? (\w+)/)!;
    const hits = findPhrase(paras, `${m[1]} ${m[2]}`);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0]![2]).toBe(2);
    expect(findPhrase(paras, "   ")).toEqual([]);
  });
});

describe("Deepgram live mapper", () => {
  it("inserts interim text, updates it, then finalises", () => {
    const m = new DeepgramLiveMapper();
    const a = m.handle(results(false, [w("Good", 0)]));
    const b = m.handle(results(false, [w("Good", 0), w("morning", 0.4)]));
    const c = m.handle(results(true, [w("Good", 0), w("morning,", 0.4), w("everyone.", 0.8)]));
    expect(a).toMatchObject([{ op: "insert", segment: { id: "L0", final: false } }]);
    expect(b).toMatchObject([{ op: "update", segment: { id: "L0", final: false } }]);
    expect(c).toMatchObject([{ op: "update", segment: { id: "L0", final: true } }]);
    const state = new TranscriptState().applyAll([...a, ...b, ...c]);
    expect(state.list().map(plainText)).toEqual(["Good morning, everyone."]);
  });
  it("starts a new segment after a final", () => {
    const m = new DeepgramLiveMapper();
    m.handle(results(true, [w("One.", 0)]));
    expect(m.handle(results(false, [w("Two", 1)]))).toMatchObject([{ op: "insert", segment: { id: "L1" } }]);
  });
  it("splits a final result at speaker changes", () => {
    const m = new DeepgramLiveMapper();
    const ev = m.handle(results(true, [w("Thanks.", 0, 0), w("Welcome.", 0.5, 1)]));
    expect(ev.map(e => e.op === "delete" || e.op === "end" ? null : [e.segment.id, e.segment.speaker])).toEqual([["L0", 0], ["L0.1", 1]]);
  });
  it("deletes interim text the provider retracts", () => {
    const m = new DeepgramLiveMapper();
    const a = m.handle(results(false, [w("Um", 0)]));
    const b = m.handle(results(true, []));
    expect(b).toEqual([{ op: "delete", id: "L0" }]);
    expect(new TranscriptState().applyAll([...a, ...b]).list()).toEqual([]);
  });
  it("applies a time offset so captions line up with the session clock", () => {
    const m = new DeepgramLiveMapper(100);
    const [e] = m.handle(results(true, [w("Hi.", 2)]));
    expect(e.op !== "delete" && e.op !== "end" && e.segment.start).toBe(102);
  });
  it("ignores non-result messages", () => {
    expect(new DeepgramLiveMapper().handle({ type: "Metadata" })).toEqual([]);
  });
});

describe("JSONL", () => {
  it("round-trips events", () => {
    const events: TranscriptEvent[] = [{ op: "delete", id: "x" }, { op: "end", at: 3 }];
    expect(parseJsonl(toJsonl(events))).toEqual(events);
  });
});

describe("live replay", () => {
  it("shows growing interim text that ends final", () => {
    const segments = fromPrerecorded(fixture);
    const replay = buildReplay(segments);
    const early = stateAt(replay, 2); // first interim after the 3rd word (~1.4s)
    expect(early.length).toBe(1);
    expect(early[0].final).toBe(false);
    const done = stateAt(replay, 1e9);
    expect(done.every(s => s.final)).toBe(true);
    expect(done.flatMap(s => s.words).length).toBe(segments.flatMap(s => s.words).length);
  });
});

describe("flowing paragraphs (live, before speakers are known)", () => {
  const seg = (id: string, speaker: number, start: number, n: number) => ({
    id, speaker, start, end: start + n * 0.3, final: true,
    words: Array.from({ length: n }, (_, i) => ({ text: `w${i}`, start: start + i * 0.3, end: start + i * 0.3 + 0.25, confidence: 0.9, speaker })),
  });
  const segs = [seg("a", 0, 0, 5), seg("b", 1, 1.6, 5), seg("c", 0, 3.2, 5)];
  it("splits at speaker changes by default", () => {
    expect(toParagraphs(segs).length).toBe(3);
  });
  it("ignores speakers and carries no speaker when bySpeaker is false", () => {
    const flow = toParagraphs(segs, { bySpeaker: false });
    expect(flow.length).toBe(1);
    expect(flow[0].speaker).toBeNull();
    expect(flow[0].words.length).toBe(15);
  });
  it("still breaks flowing text at long pauses", () => {
    expect(toParagraphs([seg("a", 0, 0, 5), seg("b", 1, 10, 5)], { bySpeaker: false }).length).toBe(2);
  });
});

it("escapes markup characters in subtitles", () => {
  const seg: Segment = { id: "a", speaker: 0, start: 0, end: 1, final: true, words: [{ text: "R&D", start: 0, end: 0.5, speaker: 0 }, { text: "<5%", start: 0.5, end: 1, speaker: 0 }] };
  expect(toWebVTT([seg], { speakerName: () => "Ada & Co" })).toContain("<v Ada &amp; Co>R&amp;D &lt;5%");
});
