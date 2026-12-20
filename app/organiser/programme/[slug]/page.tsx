"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { getEvent, isSampleProgramme, sessionsFor, speakersFor } from "@/lib/data";
import { api } from "@/components/interact";
import { useProgramme } from "@/components/programme";
import { ChevronLeft, ChevronRight } from "@/components/icons";
import { EventForm, type EventInput } from "../forms";

export default function EditEvent() {
  const { slug } = useParams<{ slug: string }>();
  const router = useRouter();
  const { refresh } = useProgramme();
  const ev = isSampleProgramme ? undefined : getEvent(slug);
  const [v, setV] = useState<EventInput | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => { if (ev && !v) setV({ title: ev.title, shortTitle: ev.shortTitle, kind: ev.kind, dateLabel: ev.dateLabel, venue: ev.venue, description: ev.description, status: ev.status, days: ev.days.map(d => ({ label: d.label, date: d.date })) }); }, [ev, v]);

  if (!ev) return <main className="page organiser"><p className="empty">Event not found.</p><Link className="btn" href="/organiser/programme">Back to programme</Link></main>;
  const list = sessionsFor(slug);

  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setMsg(null);
    const r = await api(`/api/admin/events/${slug}`, { method: "PUT", body: JSON.stringify(v) });
    setBusy(false);
    if (!r.ok) { setMsg({ ok: false, text: r.data.error ?? "Could not save." }); return; }
    setMsg({ ok: true, text: "Saved." });
    refresh();
  };
  const remove = async () => {
    if (!confirm(`Delete “${ev.title}” with its ${list.length} sessions and their slides? This can't be undone.`)) return;
    const r = await api(`/api/admin/events/${slug}`, { method: "DELETE" });
    if (!r.ok) { setMsg({ ok: false, text: r.data.error ?? "Could not delete." }); return; }
    await refresh();
    router.push("/organiser/programme");
  };

  return <main className="page organiser">
    <header className="page-top compact"><Link href="/organiser/programme" className="round-btn" aria-label="Back"><ChevronLeft /></Link></header>
    <span className="kicker">Event</span>
    <h1 className="title-lg">{ev.title}</h1>

    <section className="section">
      <div className="section-head"><h2>Sessions</h2></div>
      <Link className="btn primary block" href={`/organiser/programme/${slug}/sessions/new`}>Add session</Link>
      <ul className="list">{list.map(s => <li key={s.id}>
        <Link className="row" href={`/organiser/programme/${slug}/sessions/${s.id}`}>
          <span className="row-body"><strong>{s.title}</strong><span className="row-text">{[ev.days.find(d => d.day === s.day)?.label, `${s.start}–${s.end}`, speakersFor(s).map(p => p.name).join(", ")].filter(Boolean).join(" · ")}</span></span>
          <ChevronRight size={18} className="muted" />
        </Link>
      </li>)}</ul>
      {!list.length && <p className="empty">No sessions yet.</p>}
    </section>

    <section className="section">
      <div className="section-head"><h2>Event details</h2></div>
      {v && <form className="member-form" onSubmit={save}>
        <EventForm value={v} onChange={setV} />
        {msg && <p className={`status-msg${msg.ok ? "" : " error"}`} role="status">{msg.text}</p>}
        <div className="form-actions">
          <button className="btn primary" disabled={busy}>{busy ? "Saving…" : "Save changes"}</button>
          <span className="spacer" />
          <button type="button" className="btn danger" onClick={remove}>Delete event</button>
        </div>
      </form>}
    </section>
  </main>;
}
