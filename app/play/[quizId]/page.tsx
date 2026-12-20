"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import type { playerView } from "@/lib/interact/quiz";
import { api, OPTION_CLASS, OPTION_SHAPES, useCountdown, usePoll } from "@/components/interact";
import { ChevronLeft } from "@/components/icons";

type View = ReturnType<typeof playerView>;

/** Attendee quiz screen: join with a nickname, answer on your phone, see your score. */
export default function PlayPage() {
  const { quizId } = useParams<{ quizId: string }>();
  const { data: v, error, refresh, setData } = usePoll<View>(`/api/quiz/${quizId}`, 1000);
  const [nick, setNick] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const left = useCountdown(v?.endsAt ?? 0, v?.now);

  // Prefill the nickname used last time.
  useEffect(() => { setNick(localStorage.getItem("sbl-quiz-nick") ?? ""); }, []);

  if (error?.status === 404) return <main className="page"><p className="empty">This quiz doesn't exist.</p></main>;
  if (!v) return <main className="page play"><p className="empty">Connecting…</p></main>;

  const join = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setMsg("");
    const r = await api(`/api/quiz/${quizId}/join`, { method: "POST", body: JSON.stringify({ nickname: nick }) });
    setBusy(false);
    if (!r.ok) return setMsg(r.data.error ?? "Could not join.");
    localStorage.setItem("sbl-quiz-nick", nick.trim());
    refresh();
  };

  const pick = async (option: number) => {
    if (!v.me || v.me.answer) return;
    setData(d => d && d.me ? { ...d, me: { ...d.me, answer: { option } } } : d); // instant feedback
    const r = await api(`/api/quiz/${quizId}/answer`, { method: "POST", body: JSON.stringify({ index: v.index, option }) });
    if (!r.ok) { setMsg(r.data.error ?? "Answer not accepted."); refresh(); }
  };

  const head = <header className="play-top">
    <Link href="/" className="round-btn" aria-label="Leave"><ChevronLeft /></Link>
    <span>{v.title}</span>
    {v.me && <strong className="play-score">{v.me.score.toLocaleString()}</strong>}
  </header>;

  // Not joined yet
  if (!v.me) return <main className="page play">
    {head}
    <div className="play-center">
      <span className="kicker">Live quiz · {v.players} {v.players === 1 ? "player" : "players"}</span>
      <h1 className="title-lg">{v.title}</h1>
      {v.phase === "final" ? <p className="lede">This quiz has finished.</p> : <>
        <p className="lede">Pick a nickname. It's shown on the leaderboard on the big screen.</p>
        <form onSubmit={join} className="play-join">
          <input value={nick} onChange={e => setNick(e.target.value)} placeholder="Nickname" maxLength={20} aria-label="Nickname" autoFocus />
          <button className="btn primary block" disabled={busy || nick.trim().length < 2}>{busy ? "Joining…" : "Join"}</button>
        </form>
        {v.phase !== "lobby" && <p className="qa-hint">The quiz has started: you can join for the next question.</p>}
      </>}
      {msg && <p className="qa-msg error" role="status">{msg}</p>}
    </div>
  </main>;

  const me = v.me;
  const q = v.question;

  if (v.phase === "lobby") return <main className="page play">{head}
    <div className="play-center">
      <div className="play-pulse" aria-hidden />
      <h1 className="title-md">You're in, {me.nickname}</h1>
      <p className="lede">Watch the big screen. The first question starts soon.</p>
      <p className="qa-hint">{v.players} {v.players === 1 ? "player" : "players"} waiting</p>
    </div>
  </main>;

  if (v.phase === "question" && q) {
    const secs = Math.ceil(left / 1000);
    return <main className="page play">{head}
      <div className="play-q">
        <div className="play-progress"><span>Question {v.index + 1} of {v.total}</span><span className={secs <= 5 ? "play-timer low" : "play-timer"}>{secs}</span></div>
        <div className="play-bar"><i style={{ width: `${(left / (q.seconds * 1000)) * 100}%` }} /></div>
        <h2 className="play-question">{q.text}</h2>
        {me.answer ? <div className="play-locked">
          <span className={`play-shape ${OPTION_CLASS[me.answer.option]}`}>{OPTION_SHAPES[me.answer.option]}</span>
          <p>Answer locked in</p>
          <small>{q.options[me.answer.option]}</small>
        </div> : <div className="play-options">
          {q.options.map((o, i) => <button key={i} className={`play-opt ${OPTION_CLASS[i]}`} onClick={() => pick(i)} disabled={left <= 0}>
            <span className="play-shape">{OPTION_SHAPES[i]}</span><span>{o}</span>
          </button>)}
        </div>}
        {msg && <p className="qa-msg error" role="status">{msg}</p>}
      </div>
    </main>;
  }

  if (v.phase === "reveal" && q) {
    const a = me.answer;
    const good = a && "correct" in a && a.correct;
    return <main className={`page play reveal ${a ? (good ? "good" : "bad") : "none"}`}>{head}
      <div className="play-center">
        <div className="play-verdict">{a ? (good ? "Correct" : "Not quite") : "Time's up"}</div>
        {a && "points" in a && good && <p className="play-points">+{a.points}</p>}
        {me.streak > 1 && <p className="qa-hint">🔥 {me.streak} in a row</p>}
        <p className="lede">Answer: <strong>{q.options[q.correct!]}</strong></p>
        {me.rank && <p className="qa-hint">You're {ordinal(me.rank)} of {v.players}</p>}
      </div>
    </main>;
  }

  // leaderboard or final
  return <main className="page play">{head}
    <div className="play-center">
      <span className="kicker">{v.phase === "final" ? "Final results" : `After question ${v.index + 1}`}</span>
      <h1 className="title-md">{me.rank ? `You're ${ordinal(me.rank)}` : "Leaderboard"}</h1>
      <p className="lede">{me.score.toLocaleString()} points</p>
      <ol className="play-board">
        {v.top?.map(r => <li key={r.rank} className={r.nickname === me.nickname ? "me" : ""}><span>{r.rank}</span><strong>{r.nickname}</strong><em>{r.score.toLocaleString()}</em></li>)}
      </ol>
      {v.phase === "final" && <Link href="/" className="btn block">Back to the conference</Link>}
    </div>
  </main>;
}

function ordinal(n: number) {
  const s = ["th", "st", "nd", "rd"], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
