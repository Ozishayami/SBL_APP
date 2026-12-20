"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { getEvent, getSession } from "@/lib/data";
import { sortQuestions, type PublicQuestion, type QaSettings } from "@/lib/interact/qa";
import { api, usePoll } from "@/components/interact";
import { ChevronLeft } from "@/components/icons";

type View = { settings: QaSettings; questions: PublicQuestion[]; persistent: boolean };

const ago = (ms: number) => {
  const m = Math.round((Date.now() - ms) / 60000);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`;
};

/** Attendee Q&A: ask (optionally anonymously), upvote, see what's being answered. */
export default function QaPage() {
  const { id } = useParams<{ id: string }>();
  const session = getSession(id);
  const { data, refresh, setData } = usePoll<View>(session ? `/api/sessions/${id}/qa` : null, 3000);
  const [sort, setSort] = useState<"top" | "new">("top");
  const [text, setText] = useState("");
  const [name, setName] = useState("");
  const [anon, setAnon] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ error?: boolean; text: string } | null>(null);

  const list = useMemo(() => sortQuestions(data?.questions ?? [], sort), [data, sort]);
  if (!session) return <main className="page"><p className="empty">Unknown session.</p></main>;
  const event = getEvent(session.eventSlug)!;
  const open = data?.settings.open ?? true;
  const pinned = list.find(q => q.pinned && q.status !== "answered");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setMsg(null);
    const r = await api<{ status: string }>(`/api/sessions/${id}/qa`, { method: "POST", body: JSON.stringify({ text, name: anon ? null : name }) });
    setBusy(false);
    if (!r.ok) return setMsg({ error: true, text: r.data.error ?? "Could not send." });
    setText("");
    setMsg({ text: r.data.status === "pending" ? "Sent. It appears for everyone once the organisers approve it." : "Posted." });
    refresh();
  };

  const toggleVote = async (q: PublicQuestion) => {
    // optimistic
    setData(d => d && { ...d, questions: d.questions.map(x => x.id === q.id ? { ...x, voted: !x.voted, votes: x.votes + (x.voted ? -1 : 1) } : x) });
    const r = await api(`/api/sessions/${id}/qa/${q.id}/vote`, { method: "POST" });
    if (!r.ok) refresh();
  };

  return <main className="page qa-page">
    <header className="page-top compact">
      <Link href={`/listen/${id}`} className="round-btn" aria-label="Back"><ChevronLeft /></Link>
    </header>
    <span className="kicker">{event.shortTitle} · Q&amp;A</span>
    <h1 className="title-lg">Questions</h1>
    <p className="lede">{session.title}</p>
    {data && !data.persistent && <p className="warn-note">Preview: questions are kept in server memory and reset on redeploy until Supabase is connected.</p>}

    {pinned && <div className="qa-now" aria-live="polite">
      <span className="qa-now-tag"><i /> Now answering</span>
      <p>{pinned.text}</p>
      <small>{pinned.name ?? "Anonymous"}</small>
    </div>}

    {open ? <form className="qa-ask" onSubmit={submit}>
      <textarea value={text} onChange={e => setText(e.target.value)} placeholder="Ask the speakers a question" maxLength={280} rows={3} aria-label="Your question" />
      <div className="qa-ask-row">
        <label className="qa-anon"><input type="checkbox" checked={anon} onChange={e => setAnon(e.target.checked)} /> Ask anonymously</label>
        <span className="qa-count">{text.length}/280</span>
      </div>
      {!anon && <input className="qa-name" value={name} onChange={e => setName(e.target.value)} placeholder="Your name (shown with the question)" maxLength={40} aria-label="Your name" />}
      <button className="btn primary block" disabled={busy || text.trim().length < 3}>{busy ? "Sending…" : "Send question"}</button>
      {data?.settings.moderated && <p className="qa-hint">Questions are reviewed by the organisers before they appear.</p>}
      {msg && <p className={msg.error ? "qa-msg error" : "qa-msg"} role="status">{msg.text}</p>}
    </form> : <p className="offline-note">Questions are closed for this session.</p>}

    <div className="seg qa-sort" role="tablist">
      <button role="tab" aria-selected={sort === "top"} className={sort === "top" ? "on" : ""} onClick={() => setSort("top")}>Top</button>
      <button role="tab" aria-selected={sort === "new"} className={sort === "new" ? "on" : ""} onClick={() => setSort("new")}>New</button>
    </div>

    {!data ? <p className="empty">Loading…</p> : list.length === 0 ? <p className="empty">No questions yet. Be the first to ask.</p> :
      <ul className="qa-list">
        {list.map(q => <li key={q.id} className={`qa-item ${q.status}${q.pinned ? " pinned" : ""}`}>
          <div className="qa-body">
            <p>{q.text}</p>
            <div className="qa-meta">
              <span>{q.name ?? "Anonymous"}</span>
              <span>{ago(q.createdAt)}</span>
              {q.mine && <span className="qa-mine">You</span>}
              {q.status === "pending" && <span className="qa-badge pending">Awaiting review</span>}
              {q.status === "answered" && <span className="qa-badge answered">Answered</span>}
            </div>
          </div>
          <button className={q.voted ? "qa-vote on" : "qa-vote"} onClick={() => toggleVote(q)} disabled={q.mine || q.status === "pending"}
            aria-pressed={q.voted} aria-label={`Upvote, ${q.votes} votes`}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="m6 14 6-6 6 6" /></svg>
            <span>{q.votes}</span>
          </button>
        </li>)}
      </ul>}
  </main>;
}
