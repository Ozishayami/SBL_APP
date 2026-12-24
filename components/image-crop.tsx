"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { clampView, cropRect, MAX_ZOOM, minZoom, zoomAt, type View } from "@/lib/crop";

/** What a picture is for: the shape of its frame, and the width it is stored at. */
export const CROPS = {
  face: { title: "Position the picture", aspect: 1, width: 400 },
  logo: { title: "Position the image", aspect: 1, width: 512, fit: true },
  banner: { title: "Position the banner", aspect: 3, width: 1600 },
} as const;
export type CropKind = keyof typeof CROPS;
type Job = { img: HTMLImageElement; kind: CropKind; done: (b: Blob | null) => void };

/**
 * `crop(file, kind)` opens the cropper and resolves with a small picture ready to upload,
 * or null if they cancel. Render `cropper` anywhere in the component.
 */
export function useImageCrop() {
  const [job, setJob] = useState<Job | null>(null);
  const open = useRef<Job | null>(null);
  const finish = (b: Blob | null) => { const j = open.current; open.current = null; setJob(null); if (j) { URL.revokeObjectURL(j.img.src); j.done(b); } };
  useEffect(() => () => { const j = open.current; open.current = null; if (j) { URL.revokeObjectURL(j.img.src); j.done(null); } }, []);
  const crop = async (file: File, kind: CropKind): Promise<Blob | null> => {
    const img = new Image();
    img.src = URL.createObjectURL(file);
    try { await img.decode(); if (!img.naturalWidth || !img.naturalHeight) throw new Error(); }
    catch { URL.revokeObjectURL(img.src); throw new Error("That file isn't an image this browser can read."); }
    return new Promise(done => { finish(null); const j = { img, kind, done }; open.current = j; setJob(j); });
  };
  return { crop, cropper: job && createPortal(<Cropper key={job.img.src} img={job.img} kind={job.kind} onDone={finish} />, document.body) };
}

function Cropper({ img, kind, onDone }: { img: HTMLImageElement; kind: CropKind; onDone: (b: Blob | null) => void }) {
  const { title, aspect, width } = CROPS[kind], fit = kind === "logo";
  const size = { w: img.naturalWidth, h: img.naturalHeight }, min = minZoom(size, aspect, fit);
  const start: View = { x: size.w / 2, y: size.h / 2, zoom: min }; // logos start whole, the rest filling the frame
  const [view, setView] = useState(start);
  const [err, setErr] = useState("");
  const dialog = useRef<HTMLDialogElement>(null), frame = useRef<HTMLDivElement>(null);
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const r = cropRect(size, aspect, view);
  const zoomTo = (z: (v: View) => number, fx = .5, fy = .5) => setView(v => zoomAt(size, aspect, v, z(v), fx, fy, fit));
  /** Move by a share of the frame's width and height. */
  const pan = (dx: number, dy: number) => setView(v => { const c = cropRect(size, aspect, v); return clampView(size, aspect, { ...v, x: v.x - dx * c.w, y: v.y - dy * c.h }, fit); });

  useEffect(() => { const d = dialog.current; if (d && !d.open) d.showModal(); }, []);
  useEffect(() => { // React's wheel listener is passive, so the page behind would scroll
    const f = frame.current!;
    const onWheel = (e: WheelEvent) => { e.preventDefault(); const b = f.getBoundingClientRect(); zoomTo(v => v.zoom * Math.exp(-e.deltaY / 400), (e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height); };
    f.addEventListener("wheel", onWheel, { passive: false });
    return () => f.removeEventListener("wheel", onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onMove = (e: React.PointerEvent) => {
    const was = fingers.current.get(e.pointerId);
    if (!was) return;
    const b = frame.current!.getBoundingClientRect(), now = { x: e.clientX, y: e.clientY };
    const other = [...fingers.current].find(([id]) => id !== e.pointerId)?.[1];
    fingers.current.set(e.pointerId, now);
    const share = other ? 2 : 1; // with two fingers the picture follows the point between them
    pan((now.x - was.x) / share / b.width, (now.y - was.y) / share / b.height);
    if (!other) return;
    const gap = (p: typeof now) => Math.max(1, Math.hypot(p.x - other.x, p.y - other.y)), k = gap(now) / gap(was);
    zoomTo(v => v.zoom * k, ((now.x + other.x) / 2 - b.left) / b.width, ((now.y + other.y) / 2 - b.top) / b.height);
  };
  const lift = (e: React.PointerEvent) => { fingers.current.delete(e.pointerId); };
  const onKey = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? .1 : .02;
    const move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (move) pan(move[0]!, move[1]!); else if (e.key === "+" || e.key === "=") zoomTo(v => v.zoom * 1.1); else if (e.key === "-") zoomTo(v => v.zoom / 1.1); else return;
    e.preventDefault();
  };
  const use = async () => {
    try { onDone(await render(img, r, aspect, width)); } catch (e) { setErr((e as Error).message); }
  };

  return <dialog ref={dialog} className="cropper" aria-labelledby="crop-title" onCancel={e => { e.preventDefault(); onDone(null); }} onClose={() => onDone(null)}>
    <h2 id="crop-title">{title}</h2>
    <div ref={frame} className={`crop-frame ${kind}`} style={{ aspectRatio: aspect }} tabIndex={0} role="group" aria-label="Picture. Use the arrow keys to move it, plus and minus to zoom." onKeyDown={onKey}
      onPointerDown={e => { if (fingers.current.size < 2) { e.currentTarget.setPointerCapture(e.pointerId); fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); } }}
      onPointerMove={onMove} onPointerUp={lift} onPointerCancel={lift} onLostPointerCapture={lift}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={img.src} alt="" draggable={false} style={{ width: `${size.w / r.w * 100}%`, height: `${size.h / r.h * 100}%`, left: `${-r.x / r.w * 100}%`, top: `${-r.y / r.h * 100}%` }} />
    </div>
    <p className="muted small">{kind === "banner" ? "Drag to move, pinch or slide to zoom. Small covers use the marked middle part." : "Drag to move, pinch or slide to zoom."}</p>
    <label className="crop-zoom"><span>Zoom</span><input type="range" min={0} max={1} step={.005} value={Math.log(view.zoom / min) / Math.log(MAX_ZOOM / min)} onChange={e => { const t = Number(e.target.value); zoomTo(() => min * (MAX_ZOOM / min) ** t); }} aria-valuetext={`${Math.round(view.zoom / min * 100)}%`} /></label>
    {err && <p className="status-msg error" role="alert">{err}</p>}
    <div className="crop-actions">
      <button type="button" className="chip" onClick={() => setView(start)}>Reset</button>
      <button type="button" className="btn" onClick={() => onDone(null)}>Cancel</button>
      <button type="button" className="btn primary" onClick={use}>Use picture</button>
    </div>
  </dialog>;
}

/** Draws the chosen part, shrunk for upload. White behind it: logos can be see-through or not fill the frame. */
function render(img: HTMLImageElement, r: { x: number; y: number; w: number }, aspect: number, width: number): Promise<Blob> {
  const canvas = document.createElement("canvas"), c = canvas.getContext("2d")!;
  canvas.width = Math.max(1, Math.min(width, Math.round(r.w))); canvas.height = Math.max(1, Math.round(canvas.width / aspect));
  const k = canvas.width / r.w;
  c.fillStyle = "#fff"; c.fillRect(0, 0, canvas.width, canvas.height);
  c.imageSmoothingQuality = "high";
  c.drawImage(img, -r.x * k, -r.y * k, img.naturalWidth * k, img.naturalHeight * k);
  return new Promise((resolve, reject) => canvas.toBlob(b => {
    if (b && b.type === "image/webp") return resolve(b);
    canvas.toBlob(j => j ? resolve(j) : reject(new Error("Could not process the image.")), "image/jpeg", 0.85); // Safari: no WebP
  }, "image/webp", 0.85));
}
