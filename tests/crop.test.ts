import { expect, it } from "vitest";
import { clampView, cropRect, MAX_ZOOM, minZoom, zoomAt } from "@/lib/crop";

const wide = { w: 1200, h: 600 };
it("starts with the largest centred crop", () => {
  expect(cropRect(wide, 1, { x: 600, y: 300, zoom: 1 })).toEqual({ x: 300, y: 0, w: 600, h: 600 });
  expect(cropRect({ w: 600, h: 900 }, 3, { x: 300, y: 450, zoom: 1 })).toEqual({ x: 0, y: 350, w: 600, h: 200 });
});
it("never lets the frame leave the picture", () => {
  expect(cropRect(wide, 1, clampView(wide, 1, { x: -500, y: 9999, zoom: 2 }))).toEqual({ x: 0, y: 300, w: 300, h: 300 });
  expect(clampView(wide, 1, { x: 600, y: 300, zoom: .1 }).zoom).toBe(1);
  expect(clampView(wide, 1, { x: 600, y: 300, zoom: 99 }).zoom).toBe(MAX_ZOOM);
});
it("can show a whole logo, centred", () => {
  expect(minZoom(wide, 1, true)).toBe(.5);
  expect(cropRect(wide, 1, clampView(wide, 1, { x: 0, y: 0, zoom: .1 }, true))).toEqual({ x: 0, y: -300, w: 1200, h: 1200 });
});
it("zooms around the point under the finger", () => {
  const v = { x: 600, y: 300, zoom: 1 }, at = (r: ReturnType<typeof cropRect>) => [r.x + r.w * .25, r.y + r.h * .75];
  expect(at(cropRect(wide, 1, zoomAt(wide, 1, v, 2, .25, .75)))).toEqual(at(cropRect(wide, 1, v)));
});
