import { expect, it } from "vitest";
import { parseProgress, withPosition } from "@/lib/progress";

it("remembers positions, newest first", () => {
  let p = withPosition({}, "a", 100.7, 7000, 1);
  p = withPosition(p, "b", 50, 7000, 2);
  expect(Object.entries(p)).toEqual([["b", { pos: 50, at: 2 }], ["a", { pos: 100, at: 1 }]]);
});
it("ignores the first seconds and drops finished recordings", () => {
  const p = withPosition({}, "a", 100, 7000, 1);
  expect(withPosition(p, "a", 0, 7000, 2)).toBe(p);
  expect(withPosition(p, "a", 6980, 7000, 2)).toEqual({});
});
it("survives bad stored data", () => {
  expect(parseProgress("nonsense")).toEqual({});
  expect(parseProgress("null")).toEqual({});
  expect(parseProgress('{"a":{"pos":"x","at":1},"b":{"pos":9,"at":1}}')).toEqual({ b: { pos: 9, at: 1 } });
});
