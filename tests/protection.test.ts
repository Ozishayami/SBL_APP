import { existsSync } from "node:fs";
import { expect, it } from "vitest";
import { quote } from "@/lib/quote";
import { admit, mayRead, maySearch, READS } from "@/lib/reading-limit";

it("copies short passages whole and cuts long ones", () => {
  expect(quote("a b\nc", 3)).toEqual({ text: "a b\nc", cut: false });
  expect(quote("a b\nc  d e", 3)).toEqual({ text: "a b\nc …", cut: true });
});
it("limits how many different transcripts an account opens, not re-reading", () => {
  let reads: Record<string, number> = {};
  for (let i = 0; i < READS.hour; i++) { const r = admit(reads, `r${i}`, 1000 + i); expect(r.ok).toBe(true); reads = r.reads; }
  expect(admit(reads, "new", 2000).ok).toBe(false);
  expect(admit(reads, "r3", 2000).ok).toBe(true);
  expect(admit(reads, "new", 3_700_000).ok).toBe(true);
  const day = Object.fromEntries(Array.from({ length: READS.day }, (_, i) => [`d${i}`, 1000]));
  expect(admit(day, "new", 4_000_000).ok).toBe(false);
  expect(admit(day, "new", 90_000_000)).toEqual({ ok: true, reads: { new: 90_000_000 } });
});
it("counts requests sent at the same moment", async () => {
  const all = await Promise.all(Array.from({ length: 50 }, (_, i) => mayRead("scraper", `x${i}`)));
  expect(all.filter(Boolean)).toHaveLength(READS.hour);
  expect(await mayRead("someone-else", "x1")).toBe(true);
});
it("slows down automated searching", () => {
  const ok = Array.from({ length: 45 }, (_, i) => maySearch("bot", 1000 + i)).filter(Boolean);
  expect(ok).toHaveLength(40);
  expect(maySearch("bot", 62_000)).toBe(true);
});
it("has no route that hands out a transcript file", () => {
  expect(existsSync("app/api/transcripts")).toBe(false);
});
