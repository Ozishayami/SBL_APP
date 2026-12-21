"use client";

import { useEffect, useMemo, useState } from "react";
import { api } from "@/components/interact";
import { useMe } from "@/components/auth";
import { PhotoPicker } from "@/components/image-upload";

type Profile = { title?: string; organization?: string; bio?: string; email?: string; phone?: string; completedMs?: number; photo?: string };
type Member = { id: string; username: string; name: string; role: "member" | "organiser"; active: boolean; createdAt: number; profile?: Profile };
type Shown = { name: string; username: string; password: string; isNew: boolean };

/**
 * Organiser: SBL member accounts (username + password) until the SBL member
 * database is integrated. Passwords are shown once, when created or reset.
 */
export default function MembersPage() {
  const me = useMe();
  const [members, setMembers] = useState<Member[] | null>(null);
  const [error, setError] = useState("");
  const [shown, setShown] = useState<Shown | null>(null);
  const [query, setQuery] = useState("");
  const [form, setForm] = useState({ name: "", username: "", role: "member" as Member["role"], password: "" });
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<string | null>(null); // member id whose speaker profile is open
  const [tab, setTab] = useState<Member["role"]>("member");

  const load = async () => {
    const r = await api<{ members: Member[] }>("/api/admin/members");
    if (r.ok) setMembers(r.data.members); else setError(r.data.error ?? "Could not load members.");
  };
  useEffect(() => { load(); }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (members ?? []).filter(m => m.role === tab && (!q || m.name.toLowerCase().includes(q) || m.username.includes(q)));
  }, [members, query, tab]);
  const count = (r: Member["role"]) => (members ?? []).filter(m => m.role === r).length;

  const suggestUsername = (name: string) => name.trim().toLowerCase().replace(/[^a-z0-9]+/g, ".").replace(/^\.+|\.+$/g, "").slice(0, 40);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(""); setShown(null);
    const r = await api<{ member: Member; password: string }>("/api/admin/members", { method: "POST", body: JSON.stringify(form) });
    setBusy(false);
    if (!r.ok) { setError(r.data.error ?? "Could not add member."); return; }
    setShown({ name: r.data.member.name, username: r.data.member.username, password: r.data.password, isNew: true });
    setTab(form.role);
    setForm({ name: "", username: "", role: form.role, password: "" });
    load();
  };

  const patch = async (m: Member, body: Record<string, unknown>, confirmText?: string) => {
    if (confirmText && !confirm(confirmText)) return;
    setError(""); setShown(null);
    const r = await api<{ member: Member; password?: string }>(`/api/admin/members/${m.id}`, { method: "PATCH", body: JSON.stringify(body) });
    if (!r.ok) { setError(r.data.error ?? "Could not update."); return; }
    if (r.data.password) setShown({ name: m.name, username: m.username, password: r.data.password, isNew: false });
    load();
  };

  const remove = async (m: Member) => {
    if (!confirm(`Delete ${m.name}'s account? They will be signed out and can't sign in again.`)) return;
    setError(""); setShown(null);
    const r = await api(`/api/admin/members/${m.id}`, { method: "DELETE" });
    if (!r.ok) { setError(r.data.error ?? "Could not delete."); return; }
    load();
  };

  return <main className="page organiser">
    <div className="ops-head"><div><h1>Accounts</h1></div></div>
    <p className="lede"><strong>Members</strong> are SBL lawyers who use the app. <strong>Staff</strong> operate this control room: they set up events, upload recordings and run sessions. Staff are not attendees and can&apos;t be added as speakers.</p>

    <form className="member-form" onSubmit={create}>
      <strong>Add an account</strong>
      <label className="field"><span>Full name</span>
        <input value={form.name} onChange={e => { const name = e.target.value; setForm(f => ({ ...f, name, username: f.username && f.username !== suggestUsername(f.name) ? f.username : suggestUsername(name) })); }} required />
      </label>
      <div className="row2">
        <label className="field"><span>Username</span>
          <input value={form.username} onChange={e => setForm(f => ({ ...f, username: e.target.value.toLowerCase() }))} autoCapitalize="none" autoCorrect="off" spellCheck={false} required />
        </label>
        <label className="field"><span>Type</span>
          <select value={form.role} onChange={e => setForm(f => ({ ...f, role: e.target.value as Member["role"] }))}>
            <option value="member">Member</option>
            <option value="organiser">Staff (control room)</option>
          </select>
        </label>
      </div>
      <label className="field"><span>Password (leave empty to generate)</span>
        <input value={form.password} onChange={e => setForm(f => ({ ...f, password: e.target.value }))} autoComplete="new-password" placeholder="At least 8 characters" />
      </label>
      <button className="btn primary" disabled={busy}>{busy ? "Adding…" : form.role === "organiser" ? "Add staff account" : "Add member"}</button>
    </form>

    {shown && <div className="cred-card" role="status">
      <p>{shown.isNew ? "Account created" : "Password reset"} for <strong>{shown.name}</strong></p>
      <p>Username: <code>{shown.username}</code></p>
      <p>Password: <code>{shown.password}</code></p>
      <small>Share this privately. It won&apos;t be shown again.</small>
    </div>}
    {error && <p className="status-msg error" role="alert">{error}</p>}

    <section className="section">
      <div className="console-tabs acct-tabs" role="tablist" aria-label="Account type">
        <button role="tab" aria-selected={tab === "member"} className={tab === "member" ? "on" : ""} onClick={() => setTab("member")}>Members <small>{count("member")}</small></button>
        <button role="tab" aria-selected={tab === "organiser"} className={tab === "organiser" ? "on" : ""} onClick={() => setTab("organiser")}>Staff <small>{count("organiser")}</small></button>
      </div>
      <label className="search"><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search by name or username" aria-label="Search members" /></label>
      {!members && !error && <p className="empty">Loading…</p>}
      <ul className="list">{filtered.map(m => <li key={m.id} className="member-row">
        <span className="row-body">
          <strong>{m.name}</strong>

          {!m.active && <span className="role-tag off">Suspended</span>}
          <span className="row-text">{m.username}{me?.username === m.username ? " · you" : ""}{m.role === "member" && !m.profile?.completedMs ? " · profile not set up" : ""}</span>
          {m.role === "member" && (m.profile?.title || m.profile?.organization) && <span className="row-text">{[m.profile.title, m.profile.organization].filter(Boolean).join(" · ")}</span>}
          {m.role === "member" && (m.profile?.email || m.profile?.phone) && <span className="row-text">{[m.profile.email, m.profile.phone].filter(Boolean).join(" · ")}</span>}
        </span>
        <span className="member-actions">
          {m.role === "member" && <button className={`chip${editing === m.id ? " on" : ""}`} onClick={() => setEditing(editing === m.id ? null : m.id)}>Speaker profile</button>}
          <button className="chip" onClick={() => patch(m, { resetPassword: true }, `Reset ${m.name}'s password? They'll be signed out.`)}>Reset password</button>
          {me?.username !== m.username && <button className="chip" onClick={() => patch(m, { role: m.role === "organiser" ? "member" : "organiser" }, m.role === "organiser" ? `Turn ${m.name} into a member? They lose control-room access.` : `Give ${m.name} control-room access? Staff accounts can't be speakers.`)}>{m.role === "organiser" ? "Make member" : "Make staff"}</button>}
          {me?.username !== m.username && <>
            <button className="chip" onClick={() => patch(m, { active: !m.active }, m.active ? `Suspend ${m.name}? They'll be signed out.` : undefined)}>{m.active ? "Suspend" : "Restore"}</button>
            <button className="chip danger" onClick={() => remove(m)}>Delete</button>
          </>}
        </span>
        {editing === m.id && <ProfileForm member={m} onSave={async profile => { await patch(m, { profile }); setEditing(null); }} />}
      </li>)}</ul>
      {members && !filtered.length && <p className="empty">{query ? "No accounts match." : tab === "organiser" ? "No staff accounts." : "No members yet."}</p>}
    </section>
  </main>;
}

/** Shown in the programme when this member speaks at a session. */
function ProfileForm({ member, onSave }: { member: Member; onSave: (p: Profile) => Promise<void> }) {
  const [p, setP] = useState<Profile>(member.profile ?? {});
  const [busy, setBusy] = useState(false);
  return <form className="member-form profile-form" onSubmit={async e => { e.preventDefault(); setBusy(true); await onSave(p); setBusy(false); }}>
    <strong>Speaker profile</strong>
    <PhotoPicker name={member.name} photo={member.profile?.photo ? `/api/slides/${member.profile.photo}` : undefined} endpoint={`/api/admin/members/${member.id}/photo`} size={64} />
    <div className="row2">
      <label className="field"><span>Title</span><input value={p.title ?? ""} onChange={e => setP({ ...p, title: e.target.value })} placeholder="e.g. Partner" /></label>
      <label className="field"><span>Organisation</span><input value={p.organization ?? ""} onChange={e => setP({ ...p, organization: e.target.value })} placeholder="e.g. Firm name" /></label>
    </div>
    <label className="field"><span>Short bio</span><textarea rows={4} value={p.bio ?? ""} onChange={e => setP({ ...p, bio: e.target.value })} /></label>
    <button className="btn primary" disabled={busy}>{busy ? "Saving…" : "Save profile"}</button>
  </form>;
}
