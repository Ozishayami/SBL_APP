import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/appwrite", async orig => ({ ...(await orig<typeof import("@/lib/appwrite")>()), appwriteEnabled: () => false }));
const { applyCaptionEvents, captionsSince, clearCaptions } = await import("@/lib/captions-store");

const seg = (id: string, start: number, text: string, final = true) => ({
  id, start, end: start + 1, final, speaker: null,
  words: text.split(" ").map((w, i) => ({ text: w, start: start + i * 0.2, end: start + i * 0.2 + 0.2, speaker: null })),
});

describe("live captions", () => {
  it("streams inserts, interim updates and deletions to pollers", async () => {
    await applyCaptionEvents("s1", [{ op: "insert", segment: seg("a", 0, "Good morning", false) }]);
    const first = await captionsSince("s1", 0);
    expect(first.segments.map(s => s.id)).toEqual(["a"]);

    await applyCaptionEvents("s1", [
      { op: "update", segment: seg("a", 0, "Good morning everyone", false) },
      { op: "update", segment: seg("a", 0, "Good morning everyone.", true) }, // last write wins in a batch
      { op: "insert", segment: seg("b", 2, "Welcome") },
    ]);
    const all = await captionsSince("s1", 0);
    expect(all.segments.map(s => [s.id, s.words.length, s.final])).toEqual([["a", 3, true], ["b", 1, true]]);

    await applyCaptionEvents("s1", [{ op: "delete", id: "b" }]);
    const later = await captionsSince("s1", 0);
    expect(later.deleted).toEqual(["b"]);
    expect(later.segments.map(s => s.id)).toEqual(["a"]);
  });

  it("ignores malformed segments and keeps sessions apart", async () => {
    expect(await applyCaptionEvents("s2", [{ op: "insert", segment: { id: 5 } as never }])).toBe(0);
    expect((await captionsSince("s2", 0)).segments).toEqual([]);
    await clearCaptions("s1");
    expect(await captionsSince("s1", 0)).toMatchObject({ segments: [], deleted: ["*"] }); // open screens drop the old text
    await applyCaptionEvents("s1", [{ op: "insert", segment: seg("c", 0, "Really starting") }]);
    expect((await captionsSince("s1", 0)).segments.map(s => s.id)).toEqual(["c"]);
  });
});
