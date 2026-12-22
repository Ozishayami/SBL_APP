"use client";

import { useRef, useState } from "react";
import { Avatar } from "@/components/ui";

/**
 * Pictures are cropped and shrunk in the browser before upload, so stored files stay small:
 * headshots become a 400 px square, banners at most 1600 px wide.
 */
export async function shrinkImage(file: File, opts: { square?: number; maxWidth?: number; fill?: string }): Promise<Blob> {
  const img = await createImageBitmap(file).catch(() => null);
  if (!img) throw new Error("That file isn't an image this browser can read.");
  const canvas = document.createElement("canvas");
  const fill = () => { if (opts.fill) { const c = canvas.getContext("2d")!; c.fillStyle = opts.fill; c.fillRect(0, 0, canvas.width, canvas.height); } }; // behind transparent logos
  if (opts.square) {
    const side = Math.min(img.width, img.height);
    canvas.width = canvas.height = Math.min(opts.square, side);
    fill();
    canvas.getContext("2d")!.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, canvas.width, canvas.height);
  } else {
    const k = Math.min(1, (opts.maxWidth ?? 1600) / img.width);
    canvas.width = Math.round(img.width * k); canvas.height = Math.round(img.height * k);
    fill();
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  }
  return new Promise((resolve, reject) => canvas.toBlob(b => {
    if (b && b.type === "image/webp") return resolve(b);
    canvas.toBlob(j => j ? resolve(j) : reject(new Error("Could not process the image.")), "image/jpeg", 0.85); // Safari: no WebP
  }, "image/webp", 0.85));
}

/** POST an image blob; returns the JSON reply or throws with the server's message. */
export async function postImage<T>(url: string, blob: Blob): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": blob.type }, body: blob }).catch(() => null);
  const d = await res?.json().catch(() => ({})) as T & { error?: string } | undefined;
  if (!res?.ok || !d) throw new Error(d?.error ?? "Could not upload the image.");
  return d;
}

/** Round picture with Add / Change / Remove. `endpoint` takes POST (image) and DELETE. */
export function PhotoPicker({ name, photo, endpoint, size = 76, onChange }: {
  name: string; photo?: string; endpoint: string; size?: number; onChange?: (photo: string | undefined) => void;
}) {
  const [current, setCurrent] = useState(photo);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]!.toUpperCase()).join("") || "?";
  const set = (p: string | undefined) => { setCurrent(p); onChange?.(p); };
  const pick = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true); setErr("");
    try { const d = await postImage<{ photo: string }>(endpoint, await shrinkImage(f, { square: 400 })); set(d.photo); }
    catch (e) { setErr((e as Error).message); }
    setBusy(false);
    if (input.current) input.current.value = "";
  };
  const remove = async () => {
    setBusy(true); setErr("");
    const r = await fetch(endpoint, { method: "DELETE" }).catch(() => null);
    if (r?.ok) set(undefined); else setErr("Could not remove the picture.");
    setBusy(false);
  };
  return <div className="photo-picker">
    <button type="button" className="photo-btn" onClick={() => input.current?.click()} disabled={busy} aria-label={current ? "Change picture" : "Add a picture"}>
      <Avatar speaker={{ name, initials, hue: 228, photo: current }} size={size} />
      {busy && <span className="photo-busy" aria-hidden />}
    </button>
    <div className="photo-actions">
      <button type="button" className="chip" onClick={() => input.current?.click()} disabled={busy}>{busy ? "Uploading…" : current ? "Change picture" : "Add picture"}</button>
      {current && <button type="button" className="chip" onClick={remove} disabled={busy}>Remove</button>}
    </div>
    {err && <p className="status-msg error" role="alert">{err}</p>}
    <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={e => pick(e.target.files?.[0])} />
  </div>;
}
