"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { getEvent, getSession } from "@/lib/data";
import { sortQuestions, type ModAction, type PublicQuestion, type QaSettings, type QuestionStatus } from "@/lib/interact/qa";
import { api, TokenGate, useOrganiserToken, usePoll } from "@/components/interact";
import { ChevronLeft } from "@/components/icons";

type View = { settings: QaSettings; questions: PublicQuestion[]; persistent: boolean };
const TABS: { key: QuestionStatus; label: string }[] = [
  { key: "pending", label: "To review" }, { key: "approved", label: "Live" }, { key: "answered", label: "Answered" }, { key: "hidden", label: "Hidden" },
];

/** Organiser Q&A moderation: approve, hide, pin "now answering", mark answered. */
export default function OrganiserQaPage() {
  const { id } = useParams<{ id: string }>();
  const session = getSession(id);
  const { token, ready, setToken, clear } = useOrganiserToken();
  const { data, error, refresh, setData } = usePoll<View>(session && token ? `/api/sessions/${id}/qa` : null, 2000, token);
  const [tab, setTab] = useState<QuestionStatus>("pending");
  const [note, setNote] = useState("");

  const groups = useMemo(() => {
    const g: Record<QuestionStatus, PublicQuestion[]> = { pending: [], approved: [], answered: [], hidden: [] };
    (data?.questions ?? []).forEach(q => g[q.status].push(q));
    return g;
  }, [data]);

  if (!session) return <main className="page"><p className="empty">Unknown session.</p></main>;
  const event = getEvent(session.eventSlug)!;
  const unauthorised = error?.status === 401;

  const act = async (q: PublicQuestion, action: ModAction) => {
    const r = await api(`/api/sessions/${id}/qa/${q.id}`, { method: "PATCH", token, body: JSON.stringify({ action }) });
    if (!r.ok) setNote(r.data.error ?? "Action failed.");
    refresh();
  };
  const setSetting = async (patch: Partial<QaSettings>) => {
    setData(d => d && { ...d, settings: { ...d.settings, ...patch } });
    const r = await api(`/api/sessions/${id}/qa/settings`, { method: "PUT", token, body: JSON.stringify(patch) });
    if (!r.ok) setNote(r.data.error ?? "Could not change the setting.");
    refresh();
  };

  const list = tab === "pending" ? sortQuestions(groups.pending, "new").reverse() : sortQuestions(groups[tab], "top");

  return <main className="page organiser">
    <header className="page-top compact">
      <Link href="/organiser" className="round-btn" aria-label="Back"><ChevronLeft /></Link>
    </header>
    <span className="kicker">{event.shortTitle} · {session.start}</span>
    <h1 className="title-lg">Q&amp;A</h1>
    <p className="lede">{session.title}</p>

    {ready && (!token || unauthorised) ? <TokenGate onSubmit={setToken} error={unauthorised ? "Organiser token not accepted." : undefined} /> : <>
      {data && !data.persistent && <p className="warn-note">Questions are kept in server memory only and reset when the app redeploys. Connect Supabase to keep them.</p>}

      {data && <div className="org-toggles">
        <label className="switch"><input type="checkbox" checked={data.settings.open} onChange={e => setSetting({ open: e.target.checked })} /><span>Accepting questions</span></label>
        <label className="switch"><input type="checkbox" checked={data.settings.moderated} onChange={e => setSetting({ moderated: e.target.checked })} /><span>Review before showing</span></label>
        <Link href={`/sessions/${id}/qa`} className="chip">Attendee view</Link>
      </div>}

      <div className="chips" role="tablist">
        {TABS.map(t => <button key={t.key} role="tab" aria-selected={tab === t.key} className={tab === t.key ? "chip on" : "chip"} onClick={() => setTab(t.key)}>
          {t.label}{groups[t.key].length ? ` · ${groups[t.key].length}` : ""}
        </button>)}
      </div>

      {!data ? <p className="empty">Loading…</p> : list.length === 0 ? <p className="empty">Nothing here.</p> :
        <ul className="qa-list">
          {list.map(q => <li key={q.id} className={`qa-item org ${q.status}${q.pinned ? " pinned" : ""}`}>
            <div className="qa-body">
              {q.pinned && <span className="qa-now-tag small"><i /> Now answering</span>}
              <p>{q.text}</p>
              <div className="qa-meta"><span>{q.name ?? "Anonymous"}</span><span>{q.votes} {q.votes === 1 ? "vote" : "votes"}</span></div>
              <div className="bm-actions">
                {q.status === "pending" && <button className="chip on" onClick={() => act(q, "approve")}>Approve</button>}
                {q.status === "approved" && (q.pinned
                  ? <button className="chip" onClick={() => act(q, "unpin")}>Unpin</button>
                  : <button className="chip on" onClick={() => act(q, "pin")}>Answer now</button>)}
                {q.status === "approved" && <button className="chip" onClick={() => act(q, "answered")}>Mark answered</button>}
                {(q.status === "answered" || q.status === "hidden") && <button className="chip" onClick={() => act(q, "reopen")}>{q.status === "hidden" ? "Restore" : "Reopen"}</button>}
                {q.status !== "hidden" && <button className="chip danger" onClick={() => act(q, "hide")}>Hide</button>}
              </div>
            </div>
          </li>)}
        </ul>}
      {note && <p className="status-msg error" role="status" onClick={() => setNote("")}>{note}</p>}
      <button className="btn small org-signout" onClick={clear}>Forget token</button>
    </>}
  </main>;
}
