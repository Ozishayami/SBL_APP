"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import type { HostAction, hostView } from "@/lib/interact/quiz";
import { api, OPTION_CLASS, OPTION_SHAPES, useCountdown, usePoll } from "@/components/interact";
import { ChevronLeft } from "@/components/icons";
import { Qr } from "@/components/qr";

type View = ReturnType<typeof hostView>;

/**
 * Host screen for the projector: lobby with join link, questions with a countdown,
 * answer distribution, leaderboard. The organiser drives it from the controls bar.
 */
export default function HostPage() {
  const { quizId } = useParams<{ quizId: string }>();
  const { data: v, error, setData } = usePoll<View>(`/api/quiz/${quizId}/host`, 1000);
  const left = useCountdown(v?.endsAt ?? 0, v?.now);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [origin, setOrigin] = useState("");
  const [embed, setEmbed] = useState(false); // shown inside the venue screen (/display)
  useEffect(() => { setOrigin(window.location.origin); setEmbed(new URLSearchParams(window.location.search).has("embed")); }, []);

  const send = async (action: HostAction) => {
    if (action === "reset" && !confirm("Reset the quiz? All players and scores are cleared.")) return;
    setBusy(true); setNote("");
    const r = await api<View>(`/api/quiz/${quizId}/host`, { method: "POST", body: JSON.stringify({ action }) });
    setBusy(false);
    if (r.ok) setData(r.data); else setNote(r.data.error ?? "Action failed.");
  };

  if (error?.status === 404) return <main className="page"><p className="empty">Unknown quiz.</p></main>;
  if (error?.status === 401) return <main className="page organiser">
    <header className="page-top compact"><Link href="/organiser" className="round-btn" aria-label="Back"><ChevronLeft /></Link></header>
    <h1 className="title-lg">Host quiz</h1>
    <p className="warn-note">Organisers only. Sign in with an organiser account.</p>
  </main>;
  if (!v) return <main className="page host"><p className="empty">Connecting…</p></main>;

  const q = v.question;
  const joinUrl = `${origin}/play/${quizId}`;
  const max = q ? Math.max(1, ...q.counts) : 1;
  const secs = Math.ceil(left / 1000);

  const controls: { label: string; action: HostAction; primary?: boolean }[] =
    v.phase === "lobby" ? [{ label: `Start quiz${v.players.length ? ` · ${v.players.length}` : ""}`, action: "start", primary: true }]
    : v.phase === "question" ? [{ label: "Reveal answer", action: "reveal", primary: true }]
    : v.phase === "reveal" ? [{ label: "Leaderboard", action: "leaderboard", primary: true }, { label: v.index + 1 < v.total ? "Next question" : "Finish", action: "next" }]
    : v.phase === "leaderboard" ? [{ label: v.index + 1 < v.total ? "Next question" : "Final results", action: "next", primary: true }]
    : [];

  return <main className={`host${embed ? " embed" : ""}`}>
    <header className="host-top">
      {!embed && <Link href="/organiser" className="round-btn" aria-label="Back"><ChevronLeft /></Link>}
      <span>{v.title}</span>
      {v.phase !== "lobby" && v.phase !== "final" && <span className="host-step">Question {v.index + 1} / {v.total}</span>}
    </header>

    {v.phase === "lobby" && <section className="host-lobby">
      <span className="kicker">Join on your phone</span>
      <p className="host-url">{joinUrl.replace(/^https?:\/\//, "")}</p>
      {origin && <Qr value={joinUrl} size={200} label="QR code: join the quiz" />}
      <p className="host-sub">Open the conference app → Live quiz, or go to the link above.</p>
      <div className="host-count"><strong>{v.players.length}</strong> {v.players.length === 1 ? "player" : "players"}</div>
      <ul className="host-players">{v.players.map(n => <li key={n}>{n}</li>)}</ul>
    </section>}

    {(v.phase === "question" || v.phase === "reveal") && q && <section className="host-q">
      <h1>{q.text}</h1>
      {v.phase === "question" && <div className="host-meta"><span className={secs <= 5 ? "host-timer low" : "host-timer"}>{secs}</span><span>{v.answered} / {v.players.length} answered</span></div>}
      <div className="host-options">
        {q.options.map((o, i) => <div key={i} className={`host-opt ${OPTION_CLASS[i]}${v.phase === "reveal" ? (i === q.correct ? " right" : " wrong") : ""}`}>
          <span className="play-shape">{OPTION_SHAPES[i]}</span>
          <span className="host-opt-text">{o}</span>
          {v.phase === "reveal" && <span className="host-opt-count">{q.counts[i]}</span>}
          {v.phase === "reveal" && <i className="host-opt-bar" style={{ width: `${(q.counts[i] / max) * 100}%` }} />}
        </div>)}
      </div>
    </section>}

    {(v.phase === "leaderboard" || v.phase === "final") && <section className="host-board">
      <span className="kicker">{v.phase === "final" ? "Final results" : "Leaderboard"}</span>
      {v.phase === "final" && v.top.length > 0 && <div className="podium">
        {[1, 0, 2].map(i => v.top[i] && <div key={i} className={`podium-step p${i + 1}`}>
          <strong>{v.top[i].nickname}</strong><span>{v.top[i].score.toLocaleString()}</span><div>{i + 1}</div>
        </div>)}
      </div>}
      <ol className="play-board host-list">
        {(v.phase === "final" ? v.top.slice(3) : v.top).map(r => <li key={r.rank}><span>{r.rank}</span><strong>{r.nickname}</strong><em>{r.score.toLocaleString()}</em></li>)}
      </ol>
      {v.top.length === 0 && <p className="empty">No players.</p>}
    </section>}

    <div className="save-bar host-controls">
      {controls.map(c => <button key={c.action} className={c.primary ? "btn primary" : "btn"} disabled={busy} onClick={() => send(c.action)}>{c.label}</button>)}
      {v.phase !== "lobby" && v.phase !== "final" && <button className="btn" disabled={busy} onClick={() => send("end")}>End</button>}
      <button className="btn danger" disabled={busy} onClick={() => send("reset")}>Reset</button>
    </div>
    {note && <p className="status-msg error" role="status">{note}</p>}
  </main>;
}
