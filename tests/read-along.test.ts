import { expect, it } from "vitest";
import { readAlongTop } from "@/lib/read-along";

it("scrolls to keep the spoken line second from the top", () => {
  expect(readAlongTop(700, 700, 0, 22)).toBe(0);    // first line: stay at the top
  expect(readAlongTop(810, 700, 0, 22)).toBe(88);   // sixth line: scroll, wherever the box is on the page
  expect(readAlongTop(722, 700, 88, 22)).toBe(88);  // already there: don't move
});
