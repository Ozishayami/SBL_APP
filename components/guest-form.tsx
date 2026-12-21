"use client";

import { useRef, useState } from "react";
import type { Guest } from "@/lib/data";
import { api } from "@/components/interact";
import { Avatar } from "@/components/ui";

/** Event-only speakers: the add/edit form used in the event console and on the voice-naming page. */

const SIZE = 400;

/** Crop to a centred square and shrink to 400 px, so headshots stay small. */
async function shrink(file: File): Promise<Blob> {
  const img = await createImageBitmap(file).catch(() => null);
  if (!img) throw new Error("That file isn't a photo this browser can read.");
  const side = Math.min(img.width, img.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = Math.min(SIZE, side);
  canvas.getContext("2d")!.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob(b => {
    if (b && b.type === "image/webp") return resolve(b);
    canvas.toBlob(j => j ? resolve(j) : reject(new Error("Could not process the photo.")), "image/jpeg", 0.85); // Safari: no WebP
  }, "image/webp", 0.85));
}

export const blankGuest = (): Omit<Guest, "id"> & { id?: string } => ({ name: "", title: "", organization: "", bio: "", linkedin: "", photo: "" });

export function GuestForm({ slug, initial, sessionId, onSaved, onCancel, compact }: {
  slug: string;
  initial?: Guest;
  /** Offer to add the new speaker to this session's line-up. */
  sessionId?: string;
  onSaved: (g: Guest) => void | Promise<void>;
  onCancel?: () => void;
  compact?: boolean;
}) {
  const [g, setG] = useState(initial ? { ...initial, linkedin: initial.linkedin ?? "", photo: initial.photo ?? "" } : blankGuest());
  const [preview, setPreview] = useState<string | null>(initial?.photo ? `/api/slides/${initial.photo}` : null);
  const [role, setRole] = useState("Panellist");
  const [addToSession, setAddToSession] = useState(true);
  const [busy, setBusy] = useState<"" | "photo" | "save">("");
  const [err, setErr] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const set = <K extends keyof typeof g>(k: K, v: (typeof g)[K]) => setG({ ...g, [k]: v });

  const pickPhoto = async (f: File | undefined) => {
    if (!f) return;
    setErr(""); setBusy("photo");
    try {
      const blob = await shrink(f);
      const res = await fetch("/api/admin/photos", { method: "POST", headers: { "Content-Type": blob.type }, body: blob }).catch(() => null);
      const d = await res?.json().catch(() => ({})) as { f?: string; error?: string } | undefined;
      if (!res?.ok || !d?.f) throw new Error(d?.error ?? "Could not upload the photo.");
      set("photo", d.f);
      setPreview(URL.createObjectURL(blob));
    } catch (e) { setErr((e as Error).message); }
    setBusy("");
    if (file.current) file.current.value = "";
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(""); setBusy("save");
    const r = await api<{ guest: Guest }>(`/api/admin/events/${slug}/guests`, { method: "POST", body: JSON.stringify({
      ...g, ...(initial ? { id: initial.id } : {}), ...(sessionId && !initial && addToSession ? { sessionId, role } : {}),
    }) });
    if (!r.ok) { setBusy(""); setErr(r.data.error ?? "Could not save."); return; }
    await onSaved(r.data.guest);
    setBusy("");
  };

  const who = { name: g.name || "New speaker", initials: (g.name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]!.toUpperCase()).join("") || "?"), hue: 220, photo: preview ?? undefined };
  return <form className={`member-form guest-form${compact ? " compact" : ""}`} onSubmit={save}>
    <div className="guest-photo">
      <Avatar speaker={who} size={64} />
      <div>
        <button type="button" className="chip" onClick={() => file.current?.click()} disabled={busy !== ""}>{busy === "photo" ? "Uploading…" : preview ? "Change headshot" : "Add headshot"}</button>
        {preview && <button type="button" className="chip" onClick={() => { set("photo", ""); setPreview(null); }} disabled={busy !== ""}>Remove</button>}
        <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={e => pickPhoto(e.target.files?.[0])} />
      </div>
    </div>
    <label className="field"><span>Full name</span><input value={g.name} onChange={e => set("name", e.target.value)} required maxLength={80} placeholder="e.g. Ngozi Adeyemi SAN" autoFocus={compact} /></label>
    <div className="row2">
      <label className="field"><span>Title <small className="muted">(optional)</small></span><input value={g.title} onChange={e => set("title", e.target.value)} maxLength={120} placeholder="e.g. Partner" /></label>
      <label className="field"><span>Organisation <small className="muted">(optional)</small></span><input value={g.organization} onChange={e => set("organization", e.target.value)} maxLength={120} placeholder="e.g. Adeyemi & Co." /></label>
    </div>
    {!compact && <>
      <label className="field"><span>Bio <small className="muted">(optional)</small></span><textarea rows={4} value={g.bio} onChange={e => set("bio", e.target.value)} maxLength={3000} /></label>
      <label className="field"><span>LinkedIn <small className="muted">(optional)</small></span><input value={g.linkedin ?? ""} onChange={e => set("linkedin", e.target.value)} inputMode="url" maxLength={500} placeholder="https://linkedin.com/in/…" /></label>
    </>}
    {sessionId && !initial && <div className="row2 guest-lineup">
      <label className="check"><input type="checkbox" checked={addToSession} onChange={e => setAddToSession(e.target.checked)} /><span>Add to this session’s line-up</span></label>
      {addToSession && <label className="field"><span>Role</span><input value={role} onChange={e => setRole(e.target.value)} maxLength={40} list="guest-roles" /></label>}
      <datalist id="guest-roles"><option value="Speaker" /><option value="Keynote speaker" /><option value="Panellist" /><option value="Moderator" /><option value="Workshop lead" /></datalist>
    </div>}
    {err && <p className="status-msg error" role="alert">{err}</p>}
    <div className="form-actions">
      <button className="btn primary" disabled={busy !== ""}>{busy === "save" ? "Saving…" : initial ? "Save speaker" : "Add speaker"}</button>
      {onCancel && <button type="button" className="btn" onClick={onCancel}>Cancel</button>}
    </div>
  </form>;
}
