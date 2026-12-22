import { expect, it } from "vitest";
import type { Segment } from "@/lib/transcript/model";
import { buildIndex, searchTranscript } from "@/lib/transcript/search";

const talk = (...lines: [number, string][]) => { // one word a second, lines 100 s apart
  const segments = lines.map(([speaker, text], i): Segment => {
    const words = text.split(" ").map((w, j) => ({ text: w, start: i * 100 + j, end: i * 100 + j + 0.9, speaker }));
    return { id: `r${i}`, speaker, start: i * 100, end: words[words.length - 1]!.end, words, final: true };
  });
  return (q: string) => searchTranscript(buildIndex(segments), q);
};

it("puts the exact phrase before scattered words", () => {
  const find = talk([0, "the tax here is a kind of withholding by the payer"], [1, "Withholding tax, is deducted at source."]);
  expect(find("withholding tax").map(m => [m.t, m.match, m.exact])).toEqual([[100, "Withholding tax,", true], [1, "tax here is a kind of withholding", false]]);
});
it("ignores case, accents, punctuation, plurals and possessives", () => {
  const find = talk([0, "The firm's e-invoicing policies matter"]);
  for (const q of ["firms", "E invoicing", "policy", "invoic", "é-invoicing"]) expect(find(q), q).toHaveLength(1);
  expect(find("invoicing policies").at(0)?.match).toBe("e-invoicing policies");
});
it("finds initials however the transcriber wrote them", () => {
  expect(talk([0, "you must remit payee monthly"])("PAYE")).toHaveLength(1);
  expect(talk([0, "the withholding tax credit note"])("WHT credit")).toHaveLength(1);
  expect(talk([0, "the payer keeps it"])("PAYE")).toHaveLength(0);
});
it("doesn't match short words inside longer ones, or words far apart", () => {
  expect(talk([0, "taxation"])("tax")).toHaveLength(0);
  expect(talk([0, "stamp " + "um ".repeat(40) + "duty"])("stamp duty")).toHaveLength(0);
});
it("counts nearby mentions once and shows only the speaker's own words around them", () => {
  const find = talk([0, "before"], [1, "stamp duty and stamp duty"], [0, "after"]);
  expect(find("stamp duty")).toEqual([expect.objectContaining({ t: 100, segmentId: "r1", before: "", match: "stamp duty", after: "and stamp duty" })]);
});
it("copes with empty and symbol-only searches", () => {
  expect(talk([0, "hello"])("?!")).toEqual([]);
  expect(searchTranscript(buildIndex([]), "tax")).toEqual([]);
});
