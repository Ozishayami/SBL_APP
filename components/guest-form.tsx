"use client";

import { useRef, useState } from "react";
import type { Guest } from "@/lib/data";
import { api } from "@/components/interact";
import { Avatar } from "@/components/ui";
import { useImageCrop } from "@/components/image-crop";
import { postImage } from "@/components/image-upload";

/** Event-only speakers: the add/edit form used in the event console and on the voice-naming page. */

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
  const { crop, cropper } = useImageCrop();
  const set = <K extends keyof typeof g>(k: K, v: (typeof g)[K]) => setG(cur => ({ ...cur, [k]: v })); // from the latest text: a photo upload can finish while someone is typing

  const pickPhoto = async (f: File | undefined) => {
    if (!f) return;
    setErr("");
    try {
      const blob = await crop(f, "face");
      if (!blob) return;
      setBusy("photo");
      const d = await postImage<{ f: string }>("/api/admin/photos", blob);
      set("photo", d.f);
      setPreview(URL.createObjectURL(blob));
    } catch (e) { setErr((e as Error).message); }
    setBusy("");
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
        <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; pickPhoto(f); }} />
        {cropper}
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
