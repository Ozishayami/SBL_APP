"use client";

import { useRef, useState } from "react";
import { useImageCrop } from "@/components/image-crop";
import { Avatar } from "@/components/ui";

/** POST an image blob; returns the JSON reply or throws with the server's message. */
export async function postImage<T>(url: string, blob: Blob): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": blob.type }, body: blob }).catch(() => null);
  const d = await res?.json().catch(() => ({})) as T & { error?: string } | undefined;
  if (!res?.ok || !d) throw new Error(d?.error ?? "Could not upload the image.");
  return d;
}

/** Round picture with Add / Change (cropped first) / Remove. `endpoint` takes POST (image) and DELETE. */
export function PhotoPicker({ name, photo, endpoint, size = 76, onChange }: {
  name: string; photo?: string; endpoint: string; size?: number; onChange?: (photo: string | undefined) => void;
}) {
  const [current, setCurrent] = useState(photo);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const { crop, cropper } = useImageCrop();
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]!.toUpperCase()).join("") || "?";
  const set = (p: string | undefined) => { setCurrent(p); onChange?.(p); };
  const pick = async (f: File | undefined) => {
    if (!f) return;
    setErr("");
    try { const b = await crop(f, "face"); if (b) { setBusy(true); set((await postImage<{ photo: string }>(endpoint, b)).photo); } }
    catch (e) { setErr((e as Error).message); }
    setBusy(false);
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
    <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; pick(f); }} />
    {cropper}
  </div>;
}
