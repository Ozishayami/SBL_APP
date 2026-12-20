import { describe, expect, it } from "vitest";
import { applyLabels, detectedSpeakers, emptyLabels, parseLabels } from "../lib/transcript/labels";
import type { Segment } from "../lib/transcript/model";

const seg = (id: string, speaker: number | null, start: number, text: string): Segment => ({
  id, speaker, start, end: start + 1, final: true,
  words: text.split(" ").map((t, i) => ({ text: t, start: start + i * 0.1, end: start + i * 0.1 + 0.1, speaker })),
});
const names: Record<string, string> = { a: "Ada Bello", b: "Chidi Okafor" };
const presenter = (id: string) => names[id];
const segs = [seg("s0", 0, 0, "Welcome everyone."), seg("s1", 1, 2, "Thank you."), seg("s2", 0, 4, "First question."), seg("s3", 2, 6, "Same person as one.")];

describe("applyLabels", () => {
  it("leaves unlabelled voices as Speaker N, never guessing", () => {
    const { segments, who } = applyLabels(segs, emptyLabels(), presenter);
    expect(segments.map(s => who(s.speaker)?.name)).toEqual(["Speaker 1", "Speaker 2", "Speaker 1", "Speaker 3"]);
    expect(who(segments[0].speaker)?.confirmed).toBe(false);
  });
  it("names voices with presenters or typed names", () => {
    const { segments, who } = applyLabels(segs, { speakers: { "0": { presenterId: "a" }, "1": { name: "Audience member" } }, segments: {} }, presenter);
    expect(segments.map(s => who(s.speaker)?.name)).toEqual(["Ada Bello", "Audience member", "Ada Bello", "Speaker 3"]);
    expect(who(segments[0].speaker)?.confirmed).toBe(true);
  });
  it("merges two detected voices assigned to the same person", () => {
    const { segments } = applyLabels(segs, { speakers: { "1": { presenterId: "b" }, "2": { presenterId: "b" } }, segments: {} }, presenter);
    expect(segments[1].speaker).toBe(segments[3].speaker);
  });
  it("lets a segment override beat the voice label", () => {
    const { segments, who } = applyLabels(segs, { speakers: { "0": { presenterId: "a" } }, segments: { s2: { presenterId: "b" } } }, presenter);
    expect(who(segments[2].speaker)?.name).toBe("Chidi Okafor");
    expect(segments[2].words.every(w => w.speaker === segments[2].speaker)).toBe(true);
  });
  it("ignores a presenter that no longer exists", () => {
    const { segments, who } = applyLabels(segs, { speakers: { "0": { presenterId: "gone" } }, segments: {} }, presenter);
    expect(who(segments[0].speaker)?.name).toBe("Speaker 1");
  });
});

describe("detectedSpeakers", () => {
  it("lists voices in order of first appearance with word counts", () => {
    expect(detectedSpeakers(segs).map(d => [d.index, d.words])).toEqual([[0, 4], [1, 2], [2, 4]]);
  });
});

describe("parseLabels (untrusted input)", () => {
  const exists = (id: string) => id in names;
  it("accepts valid labels and trims names", () => {
    expect(parseLabels({ speakers: { "0": { presenterId: "a" }, "1": { name: "  Guest  " } }, segments: { s2: { name: "Q" } } }, exists))
      .toEqual({ speakers: { "0": { presenterId: "a" }, "1": { name: "Guest" } }, segments: { s2: { name: "Q" } } });
  });
  it("drops empty assignments", () => {
    expect(parseLabels({ speakers: { "0": { name: " " } } }, exists)).toEqual({ speakers: {}, segments: {} });
  });
  it.each([
    ["unknown presenter", { speakers: { "0": { presenterId: "zzz" } } }],
    ["bad speaker key", { speakers: { abc: { name: "x" } } }],
    ["name too long", { speakers: { "0": { name: "x".repeat(81) } } }],
    ["array", { speakers: [] }],
    ["not an object", "hello"],
  ])("rejects %s", (_n, input) => {
    expect(parseLabels(input, exists)).toBeNull();
  });
});
