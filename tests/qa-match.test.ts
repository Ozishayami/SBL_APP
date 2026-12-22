import { describe, expect, it } from "vitest";
import { matchQuestions, stem } from "../lib/transcript/qa-match";
import type { Segment } from "../lib/transcript/model";

let clock = 0;
const seg = (speaker: number, text: string): Segment => {
  const words = text.split(" ").map(t => { const w = { text: t, start: clock, end: clock + 0.4, speaker }; clock += 0.5; return w; });
  clock += 2;
  return { id: `s${clock}`, speaker, start: words[0]!.start, end: words[words.length - 1]!.end, words, final: true };
};
const filler = (n: number) => Array.from({ length: n }, (_, i) => ["the", "practice", "today", "clients", "matters", "review"][i % 6]).join(" ");

function session() {
  clock = 0;
  return [
    seg(0, "Welcome everyone. Please drop your questions in the box and we will take as many questions as we can."),
    seg(1, filler(80)),
    seg(0, "Somebody is asking, does withholding tax apply to services for foreign clients? Another question: do credit notes expire? Let us take them one by one."),
    seg(2, "On foreign clients, invoices for services to foreign clients are zero rated for VAT. " + filler(60)),
    seg(0, "Thank you. The next question goes to our second panelist, which says: should a sole practitioner register a separate business name for tax?"),
    seg(1, "Yes, a sole practitioner should register the business name because " + filler(70)),
    seg(1, filler(40)),
    seg(0, "Thank you very much for that answer. Moving on to the next part of our programme with more conversation."),
    seg(2, filler(50)),
  ];
}

describe("matching Q&A questions to the transcript", () => {
  it("does nothing without questions", () => {
    expect(matchQuestions(session(), [])).toEqual([]);
  });

  it("finds where a question read by the moderator is answered", () => {
    const segs = session();
    const [a] = matchQuestions(segs, [{ id: "q1", text: "Should a sole practitioner register a separate business name for tax purposes?" }]);
    expect(a?.questionId).toBe("q1");
    expect(a!.askedAt).toBeGreaterThanOrEqual(segs[4]!.start - 1);
    expect(a!.askedAt).toBeLessThan(segs[5]!.start);
    expect(a!.answerStart).toBe(segs[5]!.start);   // the panelist's reply
    expect(a!.answerEnd).toBe(segs[7]!.start);     // until the moderator moves on
  });

  it("leaves unrelated questions and batch-read ones that were never answered unmatched", () => {
    const r = matchQuestions(session(), [
      { id: "football", text: "Which football club will win the league this season?" },
      { id: "foreign", text: "Does withholding tax apply to services for foreign clients?" },
      { id: "credit", text: "Do credit notes expire?" },
    ]);
    expect(r.map(a => a.questionId)).not.toContain("football");
    expect(r.map(a => a.questionId)).not.toContain("credit");
  });

  it("ignores case, punctuation and plural endings", () => {
    expect(stem("Firms'")).toBe(stem("firm"));
    expect(stem("Clients,")).toBe("client");
  });
});
