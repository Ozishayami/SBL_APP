"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { DEFAULT_BODY, getBody, type Body, type Director } from "@/lib/bodies";
import { api } from "@/components/interact";
import { useImageCrop, type CropKind } from "@/components/image-crop";
import { postImage } from "@/components/image-upload";
import { BodyMark, bodyCounts } from "@/components/library";
import { useProgramme } from "@/components/programme";
import { Avatar } from "@/components/ui";
import { ChevronLeft } from "@/components/icons";

/** Organiser: create ("new") or edit one body. */
export default function BodyEditor() {
  useProgramme();
  const id = useParams<{ id: string }>().id;
  const body = id === "new" ? undefined : getBody(id);
  return <main className="page organiser">
    <header className="page-top compact"><Link href="/organiser/bodies" className="round-btn" aria-label="Back to bodies"><ChevronLeft /></Link></header>
    {id !== "new" && !body ? <p className="empty">No such body.</p> : <>
      <h1 className="title-lg">{body ? body.name : "New body"}</h1>
      <BodyForm key={id} body={body} />
    </>}
  </main>;
}

type Row = Director & { key: number };

function BodyForm({ body }: { body?: Body }) {
  const router = useRouter();
  const { refresh } = useProgramme();
  const [name, setName] = useState(body?.name ?? "");
  const [short, setShort] = useState(body?.short ?? "");
  const [tagline, setTagline] = useState(body?.tagline ?? "");
  const [about, setAbout] = useState(body?.about ?? "");
  const [image, setImage] = useState(body?.image ?? "");
  const [rows, setRows] = useState<Row[]>((body?.directors ?? []).map((d, key) => ({ ...d, key })));
  const nextKey = useRef(rows.length);
  const [uploading, setUploading] = useState(0);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const patch = (key: number, p: Partial<Director>) => setRows(l => l.map(r => r.key === key ? { ...r, ...p } : r));
  const up = (i: number) => setRows(l => { const n = [...l]; [n[i - 1], n[i]] = [n[i]!, n[i - 1]!]; return n; });
  const { crop, cropper } = useImageCrop();
  const upload = async (f: File, kind: CropKind, done: (f: string) => void) => {
    setUploading(n => n + 1); setMsg(null);
    try { const b = await crop(f, kind); if (b) done((await postImage<{ f: string }>("/api/admin/photos", b)).f); }
    catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
    setUploading(n => n - 1);
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setMsg(null);
    const r = await api<{ body: Body }>(body ? `/api/admin/bodies/${body.id}` : "/api/admin/bodies", {
      method: body ? "PUT" : "POST", body: JSON.stringify({ name, short, tagline, about, image, directors: rows.map(({ key: _k, ...d }) => d) }),
    });
    if (r.ok) await refresh();
    setBusy(false);
    if (!r.ok) return setMsg({ ok: false, text: r.data.error ?? "Could not save." });
    if (body) setMsg({ ok: true, text: "Saved." }); else router.replace(`/organiser/bodies/${r.data.body.id}`);
  };
  const remove = async () => {
    if (!body || !confirm(`Delete “${body.name}”?`)) return;
    setBusy(true); setMsg(null);
    const r = await api(`/api/admin/bodies/${body.id}`, { method: "DELETE" });
    if (!r.ok) { setBusy(false); return setMsg({ ok: false, text: r.data.error ?? "Could not delete." }); }
    router.replace("/organiser/bodies"); await refresh();
  };

  return <form className="member-form event-form" onSubmit={save}>
    {cropper}
    <fieldset className="form-group"><legend>Profile</legend>
      <div className="body-image">
        <BodyMark body={{ id: body?.id ?? "", short: short || "?", name, about, image }} size={72} />
        <div className="org-links">
          <ImageButton label={image ? "Change image" : "Upload image"} disabled={uploading > 0} onPick={f => upload(f, "logo", setImage)} />
          {image && <button type="button" className="chip" onClick={() => setImage("")}>Remove</button>}
        </div>
      </div>
      <label className="field"><span>Name</span><input value={name} onChange={e => setName(e.target.value)} required maxLength={100} placeholder="e.g. Section on Legal Practice" /></label>
      <label className="field"><span>Short name <small className="muted">(shown on labels)</small></span><input value={short} onChange={e => setShort(e.target.value)} required maxLength={12} placeholder="e.g. SLP" /></label>
      <label className="field"><span>One line <small className="muted">(shown under the name)</small></span><input value={tagline} onChange={e => setTagline(e.target.value)} maxLength={120} placeholder="e.g. Litigation, advisory work and running a practice." /></label>
      <label className="field"><span>About</span><textarea rows={6} value={about} onChange={e => setAbout(e.target.value)} maxLength={3000} placeholder="What the body does and who it’s for." /></label>
    </fieldset>
    <fieldset className="form-group"><legend>Current directors</legend>
      {rows.length > 0 && <div className="director-rows">{rows.map((d, i) => <div key={d.key} className="director-row">
        <Avatar speaker={{ name: d.name, initials: d.name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]!.toUpperCase()).join("") || "?", hue: 226, photo: d.photo && `/api/slides/${d.photo}` }} size={52} />
        <div className="fields">
          <input aria-label={`Director ${i + 1} name`} value={d.name} onChange={e => patch(d.key, { name: e.target.value })} required maxLength={80} placeholder="Full name" />
          <input aria-label={`Director ${i + 1} position`} value={d.role} onChange={e => patch(d.key, { role: e.target.value })} maxLength={80} placeholder="Position, e.g. Chairperson" />
        </div>
        <div className="org-links">
          <ImageButton label={d.photo ? "Change photo" : "Add photo"} disabled={uploading > 0} onPick={f => upload(f, "face", photo => patch(d.key, { photo }))} />
          {d.photo && <button type="button" className="chip" onClick={() => patch(d.key, { photo: undefined })}>Remove photo</button>}
          {i > 0 && <button type="button" className="chip" onClick={() => up(i)}>Move up</button>}
          <button type="button" className="chip danger" onClick={() => setRows(l => l.filter(r => r.key !== d.key))}>Remove</button>
        </div>
      </div>)}</div>}
      <div className="form-actions"><button type="button" className="chip" disabled={rows.length >= 40} onClick={() => setRows(l => [...l, { key: nextKey.current++, name: "", role: "" }])}>Add a director</button></div>
    </fieldset>
    {msg && <p className={msg.ok ? "status-msg" : "status-msg error"} role={msg.ok ? "status" : "alert"}>{msg.text}</p>}
    <div className="form-actions">
      <button className="btn primary" disabled={busy || uploading > 0}>{uploading ? "Uploading…" : busy ? "Saving…" : body ? "Save" : "Create body"}</button>
      {body && body.id !== DEFAULT_BODY && !bodyCounts(body.id).total && <button type="button" className="btn" onClick={remove} disabled={busy}>Delete body</button>}
    </div>
  </form>;
}

function ImageButton({ label, disabled, onPick }: { label: string; disabled: boolean; onPick: (f: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return <>
    <button type="button" className="chip" onClick={() => input.current?.click()} disabled={disabled}>{label}</button>
    <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onPick(f); }} />
  </>;
}
