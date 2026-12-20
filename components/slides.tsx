"use client";

import type { Slide } from "@/lib/data";

/** One slide: an uploaded page image, or a (sample) text slide. */
export function SlideImage({ slide, className = "" }: { slide: Slide; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img className={`slide-img ${className}`} src={slide.image} alt={slide.title} width={slide.w} height={slide.h} decoding="async" draggable={false} />;
}

type PdfJs = {
  GlobalWorkerOptions: { workerSrc: string };
  getDocument: (src: { data: ArrayBuffer }) => { promise: Promise<PdfDoc>; destroy: () => Promise<void> };
};
type PdfDoc = { numPages: number; getPage: (n: number) => Promise<PdfPage> };
type PdfPage = {
  getViewport: (o: { scale: number }) => { width: number; height: number };
  render: (o: { canvas: HTMLCanvasElement; canvasContext: CanvasRenderingContext2D; viewport: unknown }) => { promise: Promise<void> };
  cleanup: () => void;
};

let pdfjs: Promise<PdfJs> | null = null;
const loadPdfJs = () => pdfjs ??= (import(/* webpackIgnore: true */ "/pdfjs/pdf.min.mjs" as string) as Promise<PdfJs>).then(m => {
  m.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
  return m;
});

export type UploadedPage = { f: string; w: number; h: number };
export type Progress = { stage: "reading" | "pages" | "saving"; done: number; total: number };

const LONG_EDGE = 1920;

function toBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob(b => {
    if (b && b.type === "image/webp") return resolve(b);
    canvas.toBlob(j => j ? resolve(j) : reject(new Error("Could not encode the page.")), "image/jpeg", 0.86); // Safari: no WebP encoding
  }, "image/webp", 0.86));
}

/**
 * Turns each PDF page into an image in the browser and uploads it to the session
 * (one request per page keeps every upload under the host's size limit).
 */
export async function uploadPdf(sessionId: string, file: File, onProgress: (p: Progress) => void): Promise<UploadedPage[]> {
  onProgress({ stage: "reading", done: 0, total: 0 });
  const lib = await loadPdfJs();
  const task = lib.getDocument({ data: await file.arrayBuffer() });
  try {
    const doc = await task.promise;
    if (doc.numPages > 200) throw new Error("That file has more than 200 pages.");
    const out: UploadedPage[] = new Array(doc.numPages);
    let done = 0;
    onProgress({ stage: "pages", done, total: doc.numPages });
    let next = 1;
    const worker = async () => {
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d")!;
      while (next <= doc.numPages) {
        const n = next++;
        const page = await doc.getPage(n);
        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: LONG_EDGE / Math.max(base.width, base.height) });
        canvas.width = Math.round(viewport.width); canvas.height = Math.round(viewport.height);
        ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvas, canvasContext: ctx, viewport }).promise;
        page.cleanup();
        const blob = await toBlob(canvas);
        const res = await fetch(`/api/sessions/${sessionId}/deck/pages`, { method: "POST", headers: { "Content-Type": blob.type }, body: blob });
        const j = await res.json().catch(() => ({})) as { f?: string; error?: string };
        if (!res.ok || !j.f) throw new Error(j.error ?? `Upload failed on page ${n}.`);
        out[n - 1] = { f: j.f, w: canvas.width, h: canvas.height };
        onProgress({ stage: "pages", done: ++done, total: doc.numPages });
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    onProgress({ stage: "saving", done: doc.numPages, total: doc.numPages });
    return out;
  } finally {
    await task.destroy().catch(() => {});
  }
}
