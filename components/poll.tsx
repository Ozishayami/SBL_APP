"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/components/interact";

export type PollView = {
  id: string; sessionId: string; question: string; options: string[]; state: "draft" | "open" | "closed";
  showResults: boolean; updatedMs: number; counts: number[]; total: number; myVote: number | null;
};

const pct = (n: number, total: number) => total ? Math.round(n / total * 100) : 0;

/** The session's current poll (open, else last closed), polled. */
export function useSessionPoll(sessionId: string | undefined, everyMs = 2500) {
  const [poll, setPoll] = useState<PollView | null>(null);
  const load = useCallback(async () => {
    if (!sessionId) return;
    const r = await api<{ poll: PollView | null }>(`/api/sessions/${sessionId}/polls`);
    if (r.ok) setPoll(r.data.poll);
  }, [sessionId]);
  useEffect(() => {
    load();
    const t = setInterval(() => { if (!document.hidden) load(); }, everyMs);
    return () => clearInterval(t);
  }, [load, everyMs]);
  return { poll, setPoll, reload: load };
}

/** Horizontal result bars. `big` is the venue-screen size. */
export function PollBars({ poll, big = false, hidden = false }: { poll: PollView; big?: boolean; hidden?: boolean }) {
  const top = Math.max(...poll.counts);
  return <ol className={`poll-bars${big ? " big" : ""}`}>
    {poll.options.map((o, i) => {
      const p = hidden ? 0 : pct(poll.counts[i], poll.total);
      const lead = !hidden && poll.total > 0 && poll.counts[i] === top;
      return <li key={i} className={`${lead ? "lead" : ""}${poll.myVote === i ? " mine" : ""}`}>
        <i style={{ width: `${p}%` }} aria-hidden />
        <span className="pb-label">{o}{poll.myVote === i && <small> · your vote</small>}</span>
        {!hidden && <span className="pb-pct">{p}%</span>}
      </li>;
    })}
  </ol>;
}

/** Members: vote in the session's live poll, then see the results. */
export function PollCard({ sessionId }: { sessionId: string }) {
  const { poll, setPoll } = useSessionPoll(sessionId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [changing, setChanging] = useState(false);
  useEffect(() => { setChanging(false); setError(""); }, [poll?.id]);
  if (!poll) return null;

  const open = poll.state === "open";
  const voted = poll.myVote !== null;
  const choosing = open && (!voted || changing);
  const vote = async (option: number) => {
    setBusy(true); setError("");
    const r = await api<{ poll: PollView }>(`/api/sessions/${sessionId}/polls/${poll.id}`, { method: "POST", body: JSON.stringify({ option }) });
    setBusy(false);
    if (r.ok) { setPoll(r.data.poll); setChanging(false); } else setError(r.data.error ?? "Your vote didn't go through. Try again.");
  };
  const resultsShown = poll.showResults && (voted || !open);

  return <section className="poll-card" id="poll" aria-live="polite">
    <div className="poll-head">
      <span className={`pill ${open ? "pill-live" : ""}`}>{open ? <><i className="live-dot" />Live poll</> : "Poll closed"}</span>
      {resultsShown && <span className="muted small">{poll.total} {poll.total === 1 ? "vote" : "votes"}</span>}
    </div>
    <h3>{poll.question}</h3>
    {choosing ? <div className="poll-options" role="group" aria-label="Options">
      {poll.options.map((o, i) => <button key={i} className={poll.myVote === i ? "on" : ""} disabled={busy} onClick={() => vote(i)}>{o}</button>)}
    </div> : <>
      <PollBars poll={poll} hidden={!resultsShown} />
      {!resultsShown && <p className="muted small">{voted ? "Thanks for voting. Results will show on the screen." : "This poll has closed."}</p>}
      {open && voted && <button className="link-btn" onClick={() => setChanging(true)}>Change my vote</button>}
    </>}
    {error && <p className="ob-error" role="alert">{error}</p>}
  </section>;
}
