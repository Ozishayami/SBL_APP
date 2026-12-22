"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { getSession, quizForSession } from "@/lib/data";
import { MODE_LABELS, MODE_ORDER, useDisplay } from "@/components/display";
import { ChevronLeft, ChevronRight } from "@/components/icons";

/** Phone remote for the venue screen: switch what the projector shows and move slides. */
export default function ScreenRemote() {
  const { id } = useParams<{ id: string }>();
  const session = getSession(id);
  const { state, set } = useDisplay(session?.id, 2000);
  if (!session) return <main className="page"><p className="empty">Unknown session.</p></main>;
  const quiz = quizForSession(session.id);
  const slides = session.slides;
  const mode = state?.mode ?? "slides";
  const slide = Math.min(state?.slide ?? 0, Math.max(0, slides.length - 1)); // the deck may have been replaced by a shorter one

  return <main className="page organiser remote">
    <header className="page-top compact"><Link href={session ? `/organiser/programme/${session.eventSlug}/sessions/${session.id}` : "/organiser/events"} className="round-btn" aria-label="Back to session"><ChevronLeft /></Link></header>
    <span className="kicker">Venue screen</span>
    <h1 className="title-lg">{session.title}</h1>

    <a className="btn primary block" href={`/display/${session.id}`} target="_blank" rel="noreferrer">Open the screen on the projector laptop</a>
    <p className="muted small">Open that link on the computer connected to the projector, press F for full screen. This phone then controls it.</p>

    <div className="section-head"><h2>Showing</h2></div>
    <div className="remote-modes">
      {MODE_ORDER.map(m =>
        <button key={m} className={mode === m ? "on" : ""} aria-pressed={mode === m} disabled={!state || (m === "quiz" && !quiz)} onClick={() => set({ mode: m })}>
          {MODE_LABELS[m]}{m === "quiz" && !quiz ? " (none)" : ""}
        </button>)}
    </div>

    <div className="section-head"><h2>Slides</h2></div>
    {slides.length ? <>
      <div className="remote-slide">
        <button className="round-btn" aria-label="Previous slide" disabled={!state || slide === 0} onClick={() => set({ mode: "slides", slide: slide - 1 })}><ChevronLeft /></button>
        <div><strong>{slide + 1} / {slides.length}</strong><span>{slides[slide]?.title}</span></div>
        <button className="round-btn" aria-label="Next slide" disabled={!state || slide >= slides.length - 1} onClick={() => set({ mode: "slides", slide: slide + 1 })}><ChevronRight /></button>
      </div>
      <p className="muted small">Members listening live see the same slide on their phones unless they choose to browse on their own.</p>
    </> : <p className="empty">This session has no slides yet.</p>}
    {quiz && mode === "quiz" && <Link className="btn block" href={`/organiser/quiz/${quiz.id}`}>Run the quiz (start, next question)</Link>}
    {mode === "poll" && <Link className="btn block" href={`/organiser/sessions/${session.id}/polls`}>Open, close and write polls</Link>}
  </main>;
}
