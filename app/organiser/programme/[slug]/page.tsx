"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { agoLabel, getEvent, getSpeaker, isSampleProgramme, quizzes, sessionsFor, speakersFor, type Guest, type Resource, type SblEvent, type Session, type SessionStatus, type Sponsor } from "@/lib/data";
import { api } from "@/components/interact";
import { useProgramme } from "@/components/programme";
import { Avatar, EventMark } from "@/components/ui";
import { GuestForm } from "@/components/guest-form";
import { ChevronLeft } from "@/components/icons";
import { AttendanceTab } from "./attendance";
import { EventForm, eventInputFrom, eventPayload, type EventInput } from "../forms";

/* Event console: everything about one event, in one place. */

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "programme", label: "Programme" },
  { id: "attendance", label: "Attendance" },
  { id: "speakers", label: "Speakers" },
  { id: "details", label: "Details" },
  { id: "updates", label: "Updates" },
  { id: "extras", label: "Sponsors & docs" },
] as const;
type Tab = typeof TABS[number]["id"];

type Msg = { ok: boolean; text: string } | null;

export default function EventConsole() {
  const { slug } = useParams<{ slug: string }>();
  const { refresh } = useProgramme();
  const ev = isSampleProgramme ? undefined : getEvent(slug);
  const [tab, setTab] = useState<Tab>("overview");
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("tab");
    if (t && TABS.some(x => x.id === t)) setTab(t as Tab);
  }, []);
  const choose = (t: Tab) => { setTab(t); window.history.replaceState(null, "", `/organiser/programme/${slug}${t === "overview" ? "" : `?tab=${t}`}`); window.scrollTo(0, 0); };

  if (!ev) return <main className="page organiser"><p className="empty">Event not found.</p><Link className="btn" href="/organiser">Back to dashboard</Link></main>;
  const draft = ev.published === false;

  return <main className="page organiser console">
    <header className="page-top compact">
      <Link href="/organiser/events" className="round-btn" aria-label="Back to events"><ChevronLeft /></Link>
      <Link href={`/events/${slug}`} className="chip">View as member</Link>
    </header>
    <div className="console-head">
      <EventMark event={ev} size={52} />
      <div>
        <span className="kicker">{ev.kind === "conference" ? "Conference" : "Webinar"}{ev.dateLabel ? ` · ${ev.dateLabel}` : ""}</span>
        <h1 className="title-md">{ev.title}</h1>
        <span className={`state-tag ${draft ? "draft" : ev.status}`}>{draft ? "Draft · only organisers can see it" : ev.status === "live" ? "Published · happening now" : ev.status === "ended" ? "Published · ended" : "Published"}</span>
      </div>
    </div>
    <nav className="console-tabs" aria-label="Event sections">
      {TABS.map(t => <button key={t.id} className={tab === t.id ? "on" : ""} aria-current={tab === t.id ? "page" : undefined} onClick={() => choose(t.id)}>{t.label}{t.id === "updates" && ev.announcements?.length ? <small>{ev.announcements.length}</small> : t.id === "speakers" && ev.guests?.length ? <small>{ev.guests.length}</small> : null}</button>)}
    </nav>
    {tab === "overview" && <Overview ev={ev} refresh={refresh} go={choose} />}
    {tab === "programme" && <ProgrammeTab ev={ev} refresh={refresh} />}
    {tab === "attendance" && <AttendanceTab ev={ev} />}
    {tab === "speakers" && <SpeakersTab ev={ev} refresh={refresh} />}
    {tab === "details" && <DetailsTab ev={ev} refresh={refresh} />}
    {tab === "updates" && <UpdatesTab ev={ev} refresh={refresh} />}
    {tab === "extras" && <ExtrasTab ev={ev} refresh={refresh} />}
  </main>;
}

type TabProps = { ev: SblEvent; refresh: (fresh?: boolean) => Promise<void> | void };

// ---------- Overview ----------
function Overview({ ev, refresh, go }: TabProps & { go: (t: Tab) => void }) {
  const list = sessionsFor(ev.slug);
  const talks = list.filter(s => s.track !== "Break");
  const speakerIds = new Set(list.flatMap(s => s.speakerIds));
  const qs = quizzes.filter(q => list.some(s => s.id === q.sessionId));
  const live = list.filter(s => s.status === "live");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const draft = ev.published === false;
  const checks: { ok: boolean; text: string; tab: Tab }[] = [
    { ok: ev.days.every(d => d.iso), text: "Dates set for every day", tab: "details" },
    { ok: Boolean(ev.venue), text: "Venue added", tab: "details" },
    { ok: ev.description.length > 40, text: "About the event written", tab: "details" },
    { ok: talks.length > 0, text: "At least one session", tab: "programme" },
    { ok: talks.length > 0 && talks.every(s => s.speakerIds.length), text: "Speakers on every session", tab: "programme" },
  ];
  const patch = async (body: Record<string, unknown>, done: string) => {
    setBusy(true); setMsg(null);
    const r = await api(`/api/admin/events/${ev.slug}`, { method: "PUT", body: JSON.stringify(body) });
    setBusy(false);
    if (!r.ok) { setMsg({ ok: false, text: r.data.error ?? "Could not save." }); return; }
    setMsg({ ok: true, text: done });
    await refresh(true);
  };

  return <>
    <section className={`publish-card${draft ? " draft" : ""}`}>
      <div>
        <strong>{draft ? "This event is a draft" : "This event is published"}</strong>
        <small>{draft ? "Members can't see it yet. Publish when the details are ready." : "Members see it on Home, in Explore and in the calendar."}</small>
      </div>
      <button className={`btn${draft ? " primary" : ""}`} disabled={busy} onClick={() => patch({ published: draft }, draft ? "Published. Members can see it now." : "Unpublished. Only organisers can see it.")}>{draft ? "Publish" : "Unpublish"}</button>
    </section>
    {msg && <p className={`status-msg${msg.ok ? "" : " error"}`} role="status">{msg.text}</p>}

    <div className="stat-grid">
      <button onClick={() => go("programme")}><b>{ev.days.length}</b><small>{ev.days.length === 1 ? "Day" : "Days"}</small></button>
      <button onClick={() => go("programme")}><b>{talks.length}</b><small>Sessions</small></button>
      <button onClick={() => go("programme")}><b>{speakerIds.size}</b><small>Speakers</small></button>
      <Link href="/organiser/quizzes"><b>{qs.length}</b><small>Quizzes</small></Link>
      <button onClick={() => go("updates")}><b>{ev.announcements?.length ?? 0}</b><small>Updates</small></button>
      <button onClick={() => go("extras")}><b>{(ev.sponsors?.length ?? 0) + (ev.resources?.length ?? 0)}</b><small>Sponsors & docs</small></button>
    </div>

    <section className="section">
      <div className="section-head"><h2>Event status</h2></div>
      <div className="status-switch" role="radiogroup" aria-label="Event status">
        {(["upcoming", "live", "ended"] as const).map(s => <button key={s} role="radio" aria-checked={ev.status === s} className={ev.status === s ? `on ${s}` : ""} disabled={busy} onClick={() => ev.status !== s && patch({ status: s }, "Status updated.")}>{s === "upcoming" ? "Upcoming" : s === "live" ? "Happening now" : "Ended"}</button>)}
      </div>
    </section>

    {live.length > 0 && <section className="section">
      <div className="section-head"><h2>Live now</h2></div>
      <ul className="list">{live.map(s => <SessionRow key={s.id} s={s} ev={ev} refresh={refresh} />)}</ul>
    </section>}

    <section className="section">
      <div className="section-head"><h2>Checklist</h2></div>
      <ul className="checklist">{checks.map(c => <li key={c.text} className={c.ok ? "ok" : ""}>
        <span className="tick" aria-hidden>{c.ok ? "✓" : ""}</span>
        <span>{c.text}</span>
        {!c.ok && <button className="chip" onClick={() => go(c.tab)}>Fix</button>}
      </li>)}</ul>
    </section>
  </>;
}

// ---------- Programme ----------
const STATUS_LABEL: Record<SessionStatus, string> = { upcoming: "Upcoming", live: "Live", ended: "Ended" };

function SessionRow({ s, ev, refresh }: { s: Session; ev: SblEvent; refresh: TabProps["refresh"] }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const people = speakersFor(s);
  const setStatus = async (status: SessionStatus) => {
    if (status === s.status) return;
    setBusy(true); setErr("");
    const r = await api(`/api/admin/sessions/${s.id}`, { method: "PATCH", body: JSON.stringify({ status }) });
    setBusy(false);
    if (!r.ok) { setErr(r.data.error ?? "Could not change status."); return; }
    await refresh(true);
  };
  const isBreak = s.track === "Break";
  return <li className={`console-session ${s.status}`}>
    <div className="cs-top">
      <span className="cs-time">{s.start}<small>{s.end}</small></span>
      <Link className="cs-body" href={`/organiser/programme/${ev.slug}/sessions/${s.id}`}>
        <strong>{s.title}</strong>
        <span className="row-text">{[s.track, s.room, people.map(p => p.name).join(", ") || (isBreak ? "" : "No speakers yet")].filter(Boolean).join(" · ")}</span>
      </Link>
    </div>
    {!isBreak && <div className="cs-controls">
      <div className="mini-seg" role="radiogroup" aria-label={`Status of ${s.title}`}>
        {(["upcoming", "live", "ended"] as const).map(st => <button key={st} role="radio" aria-checked={s.status === st} className={s.status === st ? `on ${st}` : ""} disabled={busy} onClick={() => setStatus(st)}>{STATUS_LABEL[st]}</button>)}
      </div>
      <span className="org-links">
        <Link className="chip" href={`/organiser/sessions/${s.id}/qa`}>Q&amp;A</Link>
        <Link className="chip" href={`/present/${s.id}`}>Slides</Link>
        <Link className="chip" href={`/organiser/sessions/${s.id}/polls`}>Polls</Link>
        <Link className="chip" href={`/organiser/sessions/${s.id}/display`}>Screen</Link>
        {s.delivery === "native" && <Link className="chip" href={`/organiser/sessions/${s.id}/captions`}>Captions</Link>}
        {s.delivery === "native" && <Link className="chip" href={`/organiser/programme/${ev.slug}/sessions/${s.id}#recording`}>Recording</Link>}
      </span>
    </div>}
    {err && <p className="ob-error" role="alert">{err}</p>}
  </li>;
}

function ProgrammeTab({ ev, refresh }: TabProps) {
  const list = sessionsFor(ev.slug);
  return <>
    <Link className="btn primary block" href={`/organiser/programme/${ev.slug}/sessions/new`}>Add session</Link>
    {ev.days.map(d => {
      const day = list.filter(s => s.day === d.day);
      return <section className="section" key={d.day}>
        <div className="section-head"><h2>{d.label}</h2><small className="muted">{d.date}{day.length ? ` · ${day.length} ${day.length === 1 ? "session" : "sessions"}` : ""}</small></div>
        {day.length ? <ul className="list">{day.map(s => <SessionRow key={s.id} s={s} ev={ev} refresh={refresh} />)}</ul> : <p className="empty">Nothing scheduled on this day yet.</p>}
      </section>;
    })}
  </>;
}

// ---------- Details ----------
function DetailsTab({ ev, refresh }: TabProps) {
  const router = useRouter();
  const [v, setV] = useState<EventInput>(() => eventInputFrom(ev));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setMsg(null);
    const r = await api(`/api/admin/events/${ev.slug}`, { method: "PUT", body: JSON.stringify(eventPayload(v)) });
    setBusy(false);
    if (!r.ok) { setMsg({ ok: false, text: r.data.error ?? "Could not save." }); return; }
    setMsg({ ok: true, text: "Saved." });
    await refresh(true);
  };
  const remove = async () => {
    const n = sessionsFor(ev.slug).length;
    if (!confirm(`Delete “${ev.title}” with its ${n} sessions, slides and updates? This can't be undone.`)) return;
    const r = await api(`/api/admin/events/${ev.slug}`, { method: "DELETE" });
    if (!r.ok) { setMsg({ ok: false, text: r.data.error ?? "Could not delete." }); return; }
    await refresh(true);
    router.push("/organiser");
  };
  return <form className="member-form event-form" onSubmit={save}>
    <EventForm value={v} onChange={setV} />
    {msg && <p className={`status-msg${msg.ok ? "" : " error"}`} role="status">{msg.text}</p>}
    <div className="form-actions sticky-save"><button className="btn primary" disabled={busy}>{busy ? "Saving…" : "Save details"}</button></div>
    <fieldset className="form-group danger-zone"><legend>Delete event</legend>
      <p className="muted small">Removes the event, all its sessions, slides and updates.</p>
      <button type="button" className="btn danger" onClick={remove}>Delete event</button>
    </fieldset>
  </form>;
}

// ---------- Updates (announcements) ----------
function UpdatesTab({ ev, refresh }: TabProps) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [url, setUrl] = useState("");
  const [pinned, setPinned] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const list = [...(ev.announcements ?? [])].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.at - a.at);
  const post = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setMsg(null);
    const r = await api(`/api/admin/events/${ev.slug}/announcements`, { method: "POST", body: JSON.stringify({ title, body, url, pinned }) });
    setBusy(false);
    if (!r.ok) { setMsg({ ok: false, text: r.data.error ?? "Could not post." }); return; }
    setTitle(""); setBody(""); setUrl(""); setPinned(false);
    setMsg({ ok: true, text: ev.published === false ? "Posted. Members will see it once the event is published." : "Posted. Members see it on Home and in Notifications." });
    await refresh(true);
  };
  const act = async (id: string, method: "PATCH" | "DELETE", payload?: object) => {
    if (method === "DELETE" && !confirm("Delete this update?")) return;
    const r = await api(`/api/admin/events/${ev.slug}/announcements/${id}`, { method, body: payload ? JSON.stringify(payload) : undefined });
    if (!r.ok) { setMsg({ ok: false, text: r.data.error ?? "Could not update." }); return; }
    await refresh(true);
  };
  return <>
    <form className="member-form" onSubmit={post}>
      <strong>Post an update</strong>
      <label className="field"><span>Headline</span><input value={title} onChange={e => setTitle(e.target.value)} required maxLength={140} placeholder="e.g. Day 2 starts at 9:30 in the Main hall" /></label>
      <label className="field"><span>Details <small className="muted">(optional)</small></span><textarea rows={3} value={body} onChange={e => setBody(e.target.value)} maxLength={1000} /></label>
      <label className="field"><span>Link <small className="muted">(optional)</small></span><input value={url} onChange={e => setUrl(e.target.value)} inputMode="url" maxLength={500} placeholder="https://…" /></label>
      <label className="check"><input type="checkbox" checked={pinned} onChange={e => setPinned(e.target.checked)} /><span>Pin to the top</span></label>
      <button className="btn primary" disabled={busy}>{busy ? "Posting…" : "Post update"}</button>
    </form>
    {msg && <p className={`status-msg${msg.ok ? "" : " error"}`} role="status">{msg.text}</p>}
    <section className="section">
      <div className="section-head"><h2>Posted</h2></div>
      {list.length ? <ul className="list">{list.map(a => <li key={a.id} className="update-row">
        <div className="update-body">
          <strong>{a.pinned && <span className="pin-tag">Pinned</span>}{a.title}</strong>
          {a.body && <p>{a.body}</p>}
          {a.url && <a href={a.url} target="_blank" rel="noopener noreferrer" className="small">{a.url.replace(/^https:\/\//, "")}</a>}
          <small className="muted">{agoLabel(a.at)} ago</small>
        </div>
        <div className="org-links">
          <button className="chip" onClick={() => act(a.id, "PATCH", { pinned: !a.pinned })}>{a.pinned ? "Unpin" : "Pin"}</button>
          <button className="chip danger" onClick={() => act(a.id, "DELETE")}>Delete</button>
        </div>
      </li>)}</ul> : <p className="empty">No updates yet. Use them for timing changes, room moves, reminders and links.</p>}
    </section>
  </>;
}

// ---------- Speakers ----------
function SpeakersTab({ ev, refresh }: TabProps) {
  const [editing, setEditing] = useState<Guest | "new" | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const talks = sessionsFor(ev.slug);
  const where = (id: string) => talks.filter(s => s.speakerIds.includes(id)).map(s => `${s.speakerRoles?.[id] ?? "Speaker"} · ${s.title}`);
  const memberIds = [...new Set(talks.flatMap(s => s.speakerIds))].filter(id => !getSpeaker(id)?.guest);
  const guests = ev.guests ?? [];
  const remove = async (g: Guest) => {
    const n = where(g.id).length;
    if (!confirm(`Remove ${g.name}?${n ? ` They'll come off ${n} session${n > 1 ? "s" : ""}.` : ""}`)) return;
    const r = await api(`/api/admin/events/${ev.slug}/guests/${g.id}`, { method: "DELETE" });
    if (!r.ok) { setMsg({ ok: false, text: r.data.error ?? "Could not remove." }); return; }
    setMsg({ ok: true, text: `${g.name} removed.` });
    await refresh(true);
  };
  return <>
    <section className="section">
      <div className="section-head"><h2>Event speakers</h2><p>Speakers and panellists who don’t have an account. They exist for this event only; add them to sessions under Programme.</p></div>
      {editing === "new"
        ? <GuestForm slug={ev.slug} onCancel={() => setEditing(null)} onSaved={async g => { setEditing(null); setMsg({ ok: true, text: `${g.name} added. Put them on a session under Programme.` }); await refresh(true); }} />
        : <button className="btn primary" onClick={() => { setEditing("new"); setMsg(null); }}>Add speaker</button>}
      {msg && <p className={`status-msg${msg.ok ? "" : " error"}`} role="status">{msg.text}</p>}
      {guests.length ? <ul className="list guest-list">{guests.map(g => editing !== "new" && editing?.id === g.id
        ? <li key={g.id}><GuestForm slug={ev.slug} initial={g} onCancel={() => setEditing(null)} onSaved={async x => { setEditing(null); setMsg({ ok: true, text: `${x.name} saved.` }); await refresh(true); }} /></li>
        : <li key={g.id} className="guest-row">
          <Avatar speaker={getSpeaker(g.id) ?? { name: g.name, initials: "?", hue: 220 }} size={44} />
          <div className="guest-body">
            <strong>{g.name}</strong>
            <small className="muted">{[g.title, g.organization].filter(Boolean).join(" · ") || "No title yet"}</small>
            <small>{where(g.id).join(" — ") || <span className="muted">Not on a session yet</span>}</small>
          </div>
          <div className="org-links">
            <button className="chip" onClick={() => { setEditing(g); setMsg(null); }}>Edit</button>
            <button className="chip danger" onClick={() => remove(g)}>Remove</button>
          </div>
        </li>)}</ul> : editing !== "new" && <p className="empty">No event-only speakers yet.</p>}
    </section>
    {memberIds.length > 0 && <section className="section">
      <div className="section-head"><h2>Member speakers</h2><p>Speakers with their own account. Edit their profile under Accounts.</p></div>
      <ul className="list guest-list">{memberIds.map(id => { const sp = getSpeaker(id); if (!sp) return null; return <li key={id} className="guest-row">
        <Avatar speaker={sp} size={44} />
        <div className="guest-body"><strong>{sp.name}</strong><small className="muted">{[sp.role, sp.organization].filter(Boolean).join(" · ")}</small><small>{where(id).join(" — ")}</small></div>
      </li>; })}</ul>
    </section>}
  </>;
}

// ---------- Sponsors & documents ----------
const TIERS = ["Headline", "Gold", "Silver", "Partner", "Media partner", "Supporter"];

function ExtrasTab({ ev, refresh }: TabProps) {
  const [sponsors, setSponsors] = useState<Sponsor[]>(ev.sponsors ?? []);
  const [docs, setDocs] = useState<Resource[]>(ev.resources ?? []);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setMsg(null);
    const r = await api(`/api/admin/events/${ev.slug}`, { method: "PUT", body: JSON.stringify({ sponsors: sponsors.filter(s => s.name.trim()), resources: docs.filter(d => d.title.trim() || d.url.trim()) }) });
    setBusy(false);
    if (!r.ok) { setMsg({ ok: false, text: r.data.error ?? "Could not save." }); return; }
    setMsg({ ok: true, text: "Saved." });
    await refresh(true);
  };
  const editS = (i: number, p: Partial<Sponsor>) => setSponsors(sponsors.map((s, j) => j === i ? { ...s, ...p } : s));
  const editD = (i: number, p: Partial<Resource>) => setDocs(docs.map((d, j) => j === i ? { ...d, ...p } : d));
  return <form onSubmit={save} className="extras">
    <fieldset className="member-form form-group"><legend>Sponsors and partners</legend>
      {sponsors.map((s, i) => <div className="extra-row" key={i}>
        <input aria-label="Sponsor name" value={s.name} onChange={e => editS(i, { name: e.target.value })} placeholder="Name" maxLength={80} />
        <select aria-label="Tier" value={s.tier} onChange={e => editS(i, { tier: e.target.value })}>{TIERS.map(t => <option key={t}>{t}</option>)}</select>
        <input aria-label="Website" value={s.url ?? ""} onChange={e => editS(i, { url: e.target.value })} placeholder="Website (optional)" inputMode="url" maxLength={500} />
        <button type="button" className="chip danger" onClick={() => setSponsors(sponsors.filter((_, j) => j !== i))} aria-label={`Remove ${s.name || "sponsor"}`}>Remove</button>
      </div>)}
      <button type="button" className="chip" onClick={() => setSponsors([...sponsors, { name: "", tier: "Partner" }])} disabled={sponsors.length >= 40}>Add sponsor</button>
    </fieldset>
    <fieldset className="member-form form-group"><legend>Documents and links</legend>
      <small className="muted">Programme booklet, papers, venue guide, CPD forms. Paste a link to the file (Google Drive, Dropbox, website).</small>
      {docs.map((d, i) => <div className="extra-row docs" key={i}>
        <input aria-label="Document title" value={d.title} onChange={e => editD(i, { title: e.target.value })} placeholder="Title" maxLength={120} />
        <input aria-label="Link" value={d.url} onChange={e => editD(i, { url: e.target.value })} placeholder="https://…" inputMode="url" maxLength={500} />
        <button type="button" className="chip danger" onClick={() => setDocs(docs.filter((_, j) => j !== i))} aria-label={`Remove ${d.title || "document"}`}>Remove</button>
      </div>)}
      <button type="button" className="chip" onClick={() => setDocs([...docs, { title: "", url: "" }])} disabled={docs.length >= 40}>Add document</button>
    </fieldset>
    {msg && <p className={`status-msg${msg.ok ? "" : " error"}`} role="status">{msg.text}</p>}
    <div className="form-actions sticky-save"><button className="btn primary" disabled={busy}>{busy ? "Saving…" : "Save sponsors & documents"}</button></div>
  </form>;
}
