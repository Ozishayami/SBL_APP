"use client";

import Link from "next/link";
import { getSession, isSampleProgramme, quizzes } from "@/lib/data";
import { useProgramme } from "@/components/programme";
import { ChevronLeft } from "@/components/icons";

/** Organiser: quizzes (write, then host on the big screen). */
export default function QuizzesAdmin() {
  useProgramme();
  return <main className="page organiser">
    <header className="page-top compact"><Link href="/organiser" className="round-btn" aria-label="Back"><ChevronLeft /></Link></header>
    <h1 className="title-lg">Quizzes</h1>
    <p className="lede">Write a quiz, attach it to a session, then host it from the venue screen. Members play on their phones; answers stay hidden until you reveal them.</p>
    <Link className="btn primary block" href="/organiser/quizzes/new">New quiz</Link>
    <section className="section">
      <ul className="list">{quizzes.map(q => {
        const s = q.sessionId ? getSession(q.sessionId) : undefined;
        const sample = isSampleProgramme && q.id === "warmup";
        return <li key={q.id}><div className="row org-row">
          <span className="row-body"><strong>{q.title}</strong><span className="row-text">{[`${q.count} ${q.count === 1 ? "question" : "questions"}`, s ? s.title : "No session", sample ? "Sample" : null].filter(Boolean).join(" · ")}</span></span>
          <span className="org-links">
            {!sample && <Link className="chip" href={`/organiser/quizzes/${q.id}`}>Edit</Link>}
            <Link className="chip" href={`/organiser/quiz/${q.id}`}>Host</Link>
          </span>
        </div></li>;
      })}</ul>
      {!quizzes.length && <p className="empty">No quizzes yet.</p>}
    </section>
  </main>;
}
