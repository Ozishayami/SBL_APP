"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { events, sessionsFor } from "@/lib/data";
import { api, OPTION_CLASS, OPTION_SHAPES } from "@/components/interact";
import { useProgramme } from "@/components/programme";
import { ChevronLeft } from "@/components/icons";

type Q = { text: string; options: string[]; correct: number; seconds: number };
type QuizIn = { title: string; sessionId: string; questions: Q[] };
const SECONDS = [10, 15, 20, 30, 45, 60];
const blankQ = (): Q => ({ text: "", options: ["", "", "", ""], correct: 0, seconds: 20 });

/** Write or edit a quiz (qid = "new" to create). */
export default function QuizEditor() {
  const { qid } = useParams<{ qid: string }>();
  const isNew = qid === "new";
  const router = useRouter();
  const { refresh } = useProgramme();
  const [v, setV] = useState<QuizIn | null>(isNew ? { title: "", sessionId: "", questions: [blankQ()] } : null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (isNew) return;
    api<{ quiz: QuizIn }>(`/api/admin/quizzes/${qid}`).then(r => r.ok ? setV({ title: r.data.quiz.title, sessionId: r.data.quiz.sessionId, questions: r.data.quiz.questions }) : setError(r.data.error ?? "Could not load the quiz."));
  }, [qid, isNew]);

  const setQ = (i: number, patch: Partial<Q>) => setV(x => x && { ...x, questions: x.questions.map((q, j) => j === i ? { ...q, ...patch } : q) });
  const move = (i: number, d: -1 | 1) => setV(x => { if (!x) return x; const qs = [...x.questions]; [qs[i], qs[i + d]] = [qs[i + d], qs[i]]; return { ...x, questions: qs }; });

  const save = async (e: React.FormEvent) => {
    e.preventDefault(); if (!v) return;
    setBusy(true); setError("");
    // Drop empty optional answers (keeping the correct one in place).
    const body = { ...v, questions: v.questions.map(q => {
      const keep = q.options.map((o, k) => ({ o, k })).filter(x => x.o.trim() || x.k === q.correct);
      return { ...q, options: keep.map(x => x.o), correct: keep.findIndex(x => x.k === q.correct) };
    }) };
    const r = isNew
      ? await api<{ quiz: { id: string } }>("/api/admin/quizzes", { method: "POST", body: JSON.stringify(body) })
      : await api<{ quiz: { id: string } }>(`/api/admin/quizzes/${qid}`, { method: "PUT", body: JSON.stringify(body) });
    setBusy(false);
    if (!r.ok) { setError(r.data.error ?? "Could not save."); return; }
    await refresh();
    router.push("/organiser/quizzes");
  };
  const remove = async () => {
    if (!confirm("Delete this quiz?")) return;
    const r = await api(`/api/admin/quizzes/${qid}`, { method: "DELETE" });
    if (!r.ok) { setError(r.data.error ?? "Could not delete."); return; }
    await refresh();
    router.push("/organiser/quizzes");
  };

  return <main className="page organiser">
    <header className="page-top compact"><Link href="/organiser/quizzes" className="round-btn" aria-label="Back"><ChevronLeft /></Link></header>
    <h1 className="title-lg">{isNew ? "New quiz" : v?.title || "Quiz"}</h1>
    {!v ? <p className="empty">{error || "Loading…"}</p> : <form className="quiz-editor" onSubmit={save}>
      <div className="member-form">
        <label className="field"><span>Quiz title</span><input value={v.title} onChange={e => setV({ ...v, title: e.target.value })} required maxLength={120} placeholder="e.g. Company law warm-up" /></label>
        <label className="field"><span>Session</span>
          <select value={v.sessionId} onChange={e => setV({ ...v, sessionId: e.target.value })}>
            <option value="">No session (host from Quizzes)</option>
            {events.map(ev => <optgroup key={ev.slug} label={ev.shortTitle}>{sessionsFor(ev.slug).filter(s => s.track !== "Break").map(s => <option key={s.id} value={s.id}>{s.title}</option>)}</optgroup>)}
          </select>
        </label>
        <small className="muted">Members listening to that session see a “Join the quiz” card, and the venue screen can show it.</small>
      </div>

      <ol className="q-list">{v.questions.map((q, i) => <li key={i} className="q-card">
        <div className="q-head">
          <strong>Question {i + 1}</strong>
          <span className="spacer" />
          <button type="button" className="chip" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
          <button type="button" className="chip" aria-label="Move down" disabled={i === v.questions.length - 1} onClick={() => move(i, 1)}>↓</button>
          <button type="button" className="chip danger" disabled={v.questions.length === 1} onClick={() => setV({ ...v, questions: v.questions.filter((_, j) => j !== i) })}>Delete</button>
        </div>
        <label className="field"><span className="sr-only">Question {i + 1}</span>
          <textarea rows={2} value={q.text} onChange={e => setQ(i, { text: e.target.value })} placeholder="Type the question" maxLength={200} required />
        </label>
        <div className="q-options" role="radiogroup" aria-label={`Correct answer for question ${i + 1}`}>
          {q.options.map((o, k) => <div key={k} className={`q-opt ${OPTION_CLASS[k]}${q.correct === k ? " correct" : ""}`}>
            <span className="q-shape" aria-hidden>{OPTION_SHAPES[k]}</span>
            <input value={o} onChange={e => setQ(i, { options: q.options.map((x, j) => j === k ? e.target.value : x) })} placeholder={`Answer ${k + 1}${k > 1 ? " (optional)" : ""}`} maxLength={80} aria-label={`Answer ${k + 1}`} />
            <label className="q-correct"><input type="radio" name={`correct-${i}`} checked={q.correct === k} onChange={() => setQ(i, { correct: k })} /><span>{q.correct === k ? "Correct" : "Mark correct"}</span></label>
          </div>)}
        </div>
        <div className="form-actions">
          {q.options.length < 4 && <button type="button" className="chip" onClick={() => setQ(i, { options: [...q.options, ""] })}>Add answer</button>}
          {q.options.length > 2 && <button type="button" className="chip" onClick={() => setQ(i, { options: q.options.slice(0, -1), correct: Math.min(q.correct, q.options.length - 2) })}>Remove last answer</button>}
          <span className="spacer" />
          <label className="q-time">Time
            <select value={q.seconds} onChange={e => setQ(i, { seconds: Number(e.target.value) })}>{SECONDS.map(s => <option key={s} value={s}>{s}s</option>)}</select>
          </label>
        </div>
      </li>)}</ol>
      <button type="button" className="btn block" onClick={() => setV({ ...v, questions: [...v.questions, blankQ()] })} disabled={v.questions.length >= 50}>Add question</button>

      {error && <p className="status-msg error" role="alert">{error}</p>}
      <div className="form-actions sticky-save">
        <button className="btn primary" disabled={busy}>{busy ? "Saving…" : isNew ? "Create quiz" : "Save quiz"}</button>
        {!isNew && <Link className="btn" href={`/organiser/quiz/${qid}`}>Host</Link>}
        <span className="spacer" />
        {!isNew && <button type="button" className="btn danger" onClick={remove}>Delete</button>}
      </div>
      <p className="muted small">Each question needs at least two answers; empty ones are left out. Faster correct answers score more points.</p>
    </form>}
  </main>;
}
