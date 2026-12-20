import { describe, expect, it } from "vitest";
import { addHighlight, groupBySession, highlightAt, overlapping, parseHighlights, removeHighlight, setNote, type Highlight } from "../lib/bookmarks";

const base = { trackId: "rec-1", sessionId: "s1", speaker: "Ada", text: "" };
const textFor = (a: number, b: number) => `${a}-${b}`;
const at = new Date("2026-12-20T10:00:00Z");
const add = (l: Highlight[], start: number, end: number, extra: Partial<Highlight> = {}, id?: string) =>
  addHighlight(l, { ...base, start, end, text: `t${start}`, ...extra }, textFor, at, id);

describe("highlights", () => {
  it("adds a highlight", () => {
    const l = add([], 1, 2, {}, "a");
    expect(l).toEqual([{ ...base, id: "a", start: 1, end: 2, text: "t1", createdAt: at.toISOString() }]);
  });
  it("merges overlapping highlights on the same track, keeping notes", () => {
    let l = add([], 1, 3, {}, "a");
    l = setNote(l, "a", "first");
    l = add(l, 2, 5, {}, "b");
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ id: "a", start: 1, end: 5, text: "1-5", note: "first" });
  });
  it("keeps highlights on other tracks or non-overlapping ranges separate", () => {
    let l = add([], 1, 2, {}, "a");
    l = add(l, 3, 4, {}, "b");
    l = add(l, 1, 2, { trackId: "rec-2" }, "c");
    expect(l.map(h => h.id).sort()).toEqual(["a", "b", "c"]);
  });
  it("finds the highlight covering a word", () => {
    const l = add([], 1, 3, {}, "a");
    expect(highlightAt(l, "rec-1", 1.5, 1.8)?.id).toBe("a");
    expect(highlightAt(l, "rec-1", 3.5, 3.8)).toBeUndefined();
    expect(highlightAt(l, "other", 1.5, 1.8)).toBeUndefined();
  });
  it("removes and edits notes", () => {
    let l = add([], 1, 2, {}, "a");
    l = setNote(l, "a", "x".repeat(2000));
    expect(l[0].note).toHaveLength(1000);
    expect(setNote(l, "a", "")[0].note).toBeUndefined();
    expect(removeHighlight(l, "a")).toEqual([]);
  });
  it("groups by track with highlights in transcript order", () => {
    let l = add([], 5, 6, {}, "a");
    l = add(l, 1, 2, {}, "b");
    l = add(l, 1, 2, { trackId: "rec-2", sessionId: "s2" }, "c");
    const g = groupBySession(l);
    expect(g.find(x => x.trackId === "rec-1")!.items.map(h => h.id)).toEqual(["b", "a"]);
    expect(overlapping(l, "rec-1", 0, 10)).toHaveLength(2);
  });
  it("parses stored data defensively", () => {
    expect(parseHighlights(null)).toEqual([]);
    expect(parseHighlights("not json")).toEqual([]);
    expect(parseHighlights(JSON.stringify([{ id: 1 }, { ...base, id: "ok", start: 1, end: 2, createdAt: "x" }, { ...base, id: "bad", start: 3, end: 1, createdAt: "x" }])).map(h => h.id)).toEqual(["ok"]);
  });
});
