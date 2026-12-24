/** Geometry for the picture cropper: which part of an image sits inside a frame of a fixed shape. */
export type Size = { w: number; h: number };
/** The image point at the centre of the frame, and the zoom (1 = the image just covers the frame). */
export type View = { x: number; y: number; zoom: number };
export type Rect = Size & { x: number; y: number };
export const MAX_ZOOM = 4;

/** Smallest zoom: covering the frame, or with `fit` far enough out to show the whole image. */
export function minZoom(img: Size, aspect: number, fit = false) {
  return fit ? Math.min(img.w, img.h * aspect) / Math.max(img.w, img.h * aspect) : 1;
}
/** The part of the image inside the frame, in image pixels. With `fit` it can reach past the image's edges. */
export function cropRect(img: Size, aspect: number, v: View): Rect {
  const w = Math.min(img.w, img.h * aspect) / v.zoom, h = w / aspect;
  return { x: v.x - w / 2, y: v.y - h / 2, w, h };
}
/** Keeps the zoom in range and the frame filled; a side shorter than the frame stays centred. */
export function clampView(img: Size, aspect: number, v: View, fit = false): View {
  const zoom = Math.min(MAX_ZOOM, Math.max(minZoom(img, aspect, fit), v.zoom));
  const { w, h } = cropRect(img, aspect, { ...v, zoom });
  const axis = (c: number, side: number, total: number) => side >= total ? total / 2 : Math.min(total - side / 2, Math.max(side / 2, c));
  return { x: axis(v.x, w, img.w), y: axis(v.y, h, img.h), zoom };
}
/** Zoom while the image point under (fx, fy), as fractions of the frame, stays where it is. */
export function zoomAt(img: Size, aspect: number, v: View, zoom: number, fx = .5, fy = .5, fit = false): View {
  const z = Math.min(MAX_ZOOM, Math.max(minZoom(img, aspect, fit), zoom));
  const a = cropRect(img, aspect, v), b = cropRect(img, aspect, { ...v, zoom: z });
  return clampView(img, aspect, { x: v.x + (fx - .5) * (a.w - b.w), y: v.y + (fy - .5) * (a.h - b.h), zoom: z }, fit);
}
