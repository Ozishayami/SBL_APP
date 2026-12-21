"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { getEvent, getSession } from "@/lib/data";
import { api } from "@/components/interact";
import { PollBars, type PollView } from "@/components/poll";
import { useDisplay } from "@/components/display";
import { ChevronLeft } from "@/components/icons";

const MAX = 6;
const STATE_LABEL = { draft: "Draft", open: "Open", closed: "Closed" } as const;

/** Organiser: write polls for a session, open/close them, watch results, put them on the venue screen. */
export default function PollsPage() {
  const { id } = useParams<{ id: string }>();
  const session = getSession(id);
  const event = session ? getEvent(session.eventSlug) : undefined;
  const [polls, setPolls] = useState<PollView[] | null>(null);
  const [q, setQ] = useState("");
  const [opts, setOpts] = useState(["", ""]);
  const [showResults, setShowResults] = useState(true);
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState<{ error?: boolean; text: string } | null>(null);
  const { state: screen, set: setScreen } = useDisplay(session?.id, 3000);

  const load = useCallback(async () => {
    const r = await api<{ polls: PollView[] }>(`/api/admin/sessions/${id}/polls`);
    if (r.ok) setPolls(r.data.polls); else setNote({ error: true, text: r.data.error ?? "Couldn't load polls." });
  }, [id]);
  const anyOpen = (polls ?? []).some(p => p.state === "open");
  useEffect(() => { load(); const t = setInterval(() => { if (!document.hidden) load(); }, anyOpen ? 2000 : 10000); return () => clearInterval(t); }, [load, anyOpen]);

  if (!session || !event) return <main className="page organiser"><p className="empty">Unknown session.</p><Link className="btn" href="/organiser">Back to dashboard</Link></main>;

  const reset = () => { setQ(""); setOpts(["", ""]); setShowResults(true); setEditing(null); };
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy("save"); setNote(null);
    const body = JSON.stringify({ question: q, options: opts.map(o => o.trim()), showResults });
    const r = editing
      ? await api(`/api/admin/polls/${editing}`, { method: "PATCH", body })
      : await api(`/api/admin/sessions/${id}/polls`, { method: "POST", body });
    setBusy("");
    if (!r.ok) { setNote({ error: true, text: r.data.error ?? "Couldn't save the poll." }); return; }
    setNote({ text: editing ? "Poll updated." : "Poll saved as a draft. Open it when you're ready." });
    reset(); load();
  };
  const act = async (p: PollView, body: object | null, label: string) => {
    setBusy(p.id + label); setNote(null);
    const r = body ? await api(`/api/admin/polls/${p.id}`, { method: "PATCH", body: JSON.stringify(body) }) : await api(`/api/admin/polls/${p.id}`, { method: "DELETE" });
    setBusy("");
    if (!r.ok) setNote({ error: true, text: r.data.error ?? "That didn't work." });
    load();
  };
  const edit = (p: PollView) => { setEditing(p.id); setQ(p.question); setOpts(p.options); setShowResults(p.showResults); window.scrollTo({ top: 0, behavior: "smooth" }); };

  return <main className="page organiser">
    <header className="page-top compact"><Link href={`/organiser/programme/${event.slug}?tab=programme`} className="round-btn" aria-label="Back"><ChevronLeft /></Link></header>
    <span className="kicker">{event.shortTitle}</span>
    <h1 className="title-lg">Polls</h1>
    <p className="lede">{session.title}. Members vote in the app while a poll is open; one poll is open at a time.</p>

    <form className="member-form" onSubmit={save}>
      <strong>{editing ? "Edit draft poll" : "New poll"}</strong>
      <label className="field"><span>Question</span>
        <input value={q} maxLength={200} onChange={e => setQ(e.target.value)} placeholder="e.g. Should arbitration clauses be mandatory?" required />
      </label>
      {opts.map((o, i) => <div key={i} className="poll-opt-row">
        <label className="field"><span>Option {i + 1}</span>
          <input value={o} maxLength={80} onChange={e => setOpts(opts.map((x, j) => j === i ? e.target.value : x))} required />
        </label>
        {opts.length > 2 && <button type="button" className="chip danger" onClick={() => setOpts(opts.filter((_, j) => j !== i))} aria-label={`Remove option ${i + 1}`}>Remove</button>}
      </div>)}
      <div className="form-actions">
        <button type="button" className="chip" disabled={opts.length >= MAX} onClick={() => setOpts([...opts, ""])}>Add option</button>
        <button type="button" className="chip" onClick={() => setOpts(["Yes", "No"])}>Yes / No</button>
        <button type="button" className="chip" onClick={() => setOpts(["Strongly agree", "Agree", "Disagree", "Strongly disagree"])}>Agree scale</button>
      </div>
      <label className="check"><input type="checkbox" checked={showResults} onChange={e => setShowResults(e.target.checked)} /><span>Show results to members after they vote</span></label>
      <div className="form-actions">
        <button className="btn primary" disabled={busy === "save"}>{busy === "save" ? "Saving…" : editing ? "Save changes" : "Save poll"}</button>
        {editing && <button type="button" className="btn" onClick={reset}>Cancel</button>}
      </div>
    </form>

    {note && <p className={note.error ? "status-msg error" : "status-msg"} role="status">{note.text}</p>}

    <section className="section">
      <div className="section-head"><h2>This session&apos;s polls</h2><p>Results update live. To show one on the venue screen, open it and press Show on screen.</p></div>
      {polls && !polls.length && <p className="empty">No polls yet.</p>}
      <ul className="poll-admin">{(polls ?? []).map(p => <li key={p.id} className={`poll-item ${p.state}`}>
        <div className="poll-item-head">
          <span className={`state-tag ${p.state === "open" ? "live" : p.state === "draft" ? "draft" : "ended"}`}>{STATE_LABEL[p.state]}</span>
          <span className="muted small">{p.total} {p.total === 1 ? "vote" : "votes"}{!p.showResults ? " · results hidden from members" : ""}</span>
        </div>
        <strong className="poll-q">{p.question}</strong>
        <PollBars poll={p} />
        <div className="member-actions">
          {p.state !== "open" && <button className="chip on" disabled={!!busy} onClick={() => act(p, { state: "open" }, "open")}>{p.state === "closed" ? "Reopen" : "Open poll"}</button>}
          {p.state === "open" && <button className="chip on" disabled={!!busy} onClick={() => act(p, { state: "closed" }, "close")}>Close poll</button>}
          {p.state !== "draft" && <button className={`chip${screen?.mode === "poll" ? " on" : ""}`} onClick={() => setScreen({ mode: "poll" })}>{screen?.mode === "poll" ? "On screen" : "Show on screen"}</button>}
          <button className="chip" disabled={!!busy} onClick={() => act(p, { showResults: !p.showResults }, "res")}>{p.showResults ? "Hide results from members" : "Show results to members"}</button>
          {p.state === "draft" && <button className="chip" onClick={() => edit(p)}>Edit</button>}
          <button className="chip danger" disabled={!!busy} onClick={() => confirm(`Delete “${p.question}” and its votes?`) && act(p, null, "del")}>Delete</button>
        </div>
      </li>)}</ul>
    </section>
  </main>;
}
