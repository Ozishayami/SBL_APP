"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { getEvent, getSession, speakersFor, quizForSession } from "@/lib/data";
import { sortQuestions, type PublicQuestion } from "@/lib/interact/qa";
import { usePoll } from "@/components/interact";
import { MODE_LABELS, MODE_ORDER, useDisplay, type DisplayMode } from "@/components/display";
import { PollBars, useSessionPoll } from "@/components/poll";
import { BrandLogo } from "@/components/auth";
import { Qr } from "@/components/qr";
import { SlideImage } from "@/components/slides";
import { useProgramme } from "@/components/programme";

/**
 * Venue screen (projector / TV) for one session: slides, live Q&A with a QR code,
 * the quiz, or a holding screen. Controlled here (keyboard / control bar) or from
 * an organiser's phone (Organiser → session → Display). Members' phones follow the slide.
 * Keys: ← → slides · 1 slides · 2 Q&A · 3 quiz · 4 poll · 5 holding · F full screen.
 */
export default function DisplayPage() {
  const { id } = useParams<{ id: string }>();
  const { refresh } = useProgramme();
  const session = getSession(id);
  const event = session ? getEvent(session.eventSlug) : undefined;
  const quiz = session ? quizForSession(session.id) : undefined;
  const { state, set } = useDisplay(session?.id, 1000);
  const mode: DisplayMode = state?.mode ?? "slides";
  const slides = session?.slides ?? [];
  const slide = Math.min(state?.slide ?? 0, Math.max(0, slides.length - 1));
  const [origin, setOrigin] = useState("");
  const [controls, setControls] = useState(true);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => setOrigin(window.location.origin), []);
  useEffect(() => { const t = setInterval(() => refresh(false), 10_000); return () => clearInterval(t); }, [refresh]);

  // Control bar shows on mouse move / tap, hides after 3 s.
  useEffect(() => {
    const show = () => {
      setControls(true);
      if (hideTimer.current) clearTimeout(hideTimer.current);
      hideTimer.current = setTimeout(() => setControls(false), 3000);
    };
    show();
    window.addEventListener("mousemove", show);
    window.addEventListener("touchstart", show);
    return () => { window.removeEventListener("mousemove", show); window.removeEventListener("touchstart", show); if (hideTimer.current) clearTimeout(hideTimer.current); };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT") return;
      const k = e.key.toLowerCase();
      if (["arrowright", "pagedown", " "].includes(k)) { e.preventDefault(); set({ mode: "slides", slide: slide + 1 }); }
      else if (["arrowleft", "pageup"].includes(k)) { e.preventDefault(); set({ mode: "slides", slide: slide - 1 }); }
      else if (k === "1") set({ mode: "slides" });
      else if (k === "2") set({ mode: "qa" });
      else if (k === "3" && quiz) set({ mode: "quiz" });
      else if (k === "4") set({ mode: "poll" });
      else if (k === "5") set({ mode: "blank" });
      else if (k === "f") toggleFullscreen();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [slide, quiz, set]);

  if (!session || !event) return <main className="display"><p className="empty">Unknown session.</p></main>;
  const qaUrl = `${origin}/sessions/${session.id}/qa`;

  return <main className={`display mode-${mode}${controls ? "" : " hide-cursor"}`}>
    {mode === "slides" && slides[slide]?.image && <section className="d-slide-img"><SlideImage slide={slides[slide]} /></section>}
    {mode === "slides" && !slides[slide]?.image && (slides.length ? <section className="d-slide">
      <span className="d-eyebrow">{session.title}</span>
      <h1>{slides[slide].title}</h1>
      <p>{slides[slide].body}</p>
      <div className="d-tags">{slides[slide].highlights.map(h => <span key={h}>{h}</span>)}</div>
      <span className="d-slide-num">{slide + 1} / {slides.length}</span>
    </section> : <Holding title={session.title} sub="No slides for this session." />)}

    {mode === "qa" && <QaWall sessionId={session.id} qaUrl={qaUrl} title={session.title} />}

    {mode === "quiz" && (quiz
      ? <iframe className="d-quiz" src={`/organiser/quiz/${quiz.id}?embed=1`} title="Live quiz" />
      : <Holding title={session.title} sub="No quiz for this session." />)}

    {mode === "poll" && <PollScreen sessionId={session.id} title={session.title} voteUrl={`${origin}/listen/${session.id}`} />}

    {mode === "blank" && <Holding title={session.title} sub={`${event.title} · ${session.start}–${session.end} · ${session.room}`} people={speakersFor(session).map(s => s.name).join(" · ")} />}

    {mode !== "quiz" && !(mode === "slides" && slides[slide]?.image) && <footer className="d-foot">
      <BrandLogo height={34} />
      <span className="d-foot-text">Ask questions on your phone: <strong>{qaUrl.replace(/^https?:\/\//, "")}</strong></span>
      {mode !== "qa" && mode !== "poll" && origin && <Qr value={qaUrl} size={86} label="QR code: session Q&A" />}
    </footer>}

    <nav className={`d-controls${controls ? " on" : ""}`} aria-label="Display controls">
      {MODE_ORDER.map((m, i) => <button key={m} className={mode === m ? "on" : ""} disabled={m === "quiz" && !quiz} onClick={() => set({ mode: m })} title={`${MODE_LABELS[m]} (${i + 1})`}>{MODE_LABELS[m]}</button>)}
      <span className="d-sep" />
      <button onClick={() => set({ mode: "slides", slide: slide - 1 })} disabled={slide === 0} aria-label="Previous slide">←</button>
      <span className="d-count">{slides.length ? `${slide + 1}/${slides.length}` : "–"}</span>
      <button onClick={() => set({ mode: "slides", slide: slide + 1 })} disabled={slide >= slides.length - 1} aria-label="Next slide">→</button>
      <span className="d-sep" />
      <button onClick={toggleFullscreen}>Full screen</button>
      <Link href={`/organiser/sessions/${session.id}/display`} target="_blank">Phone remote</Link>
      <Link href="/organiser">Exit</Link>
    </nav>
  </main>;
}

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else document.documentElement.requestFullscreen?.().catch(() => {});
}

function PollScreen({ sessionId, title, voteUrl }: { sessionId: string; title: string; voteUrl: string }) {
  const { poll } = useSessionPoll(sessionId, 1500);
  if (!poll) return <Holding title={title} sub="No poll for this session yet." />;
  return <section className="d-poll">
    <div className="d-poll-main">
      <span className="d-eyebrow">{poll.state === "open" ? "Live poll" : "Poll results"}</span>
      <h1>{poll.question}</h1>
      <PollBars poll={poll} big />
      <p className="d-poll-total">{poll.total} {poll.total === 1 ? "vote" : "votes"}{poll.state === "closed" ? " · poll closed" : ""}</p>
    </div>
    {poll.state === "open" && <aside className="d-qa-side">
      <Qr value={voteUrl} size={240} label="QR code: vote in the app" />
      <strong>Vote in the app</strong>
      <span>Open this session in the NBA-SBL app</span>
    </aside>}
  </section>;
}

function Holding({ title, sub, people }: { title: string; sub: string; people?: string }) {
  return <section className="d-holding">
    <BrandLogo height={72} />
    <h1>{title}</h1>
    <p>{sub}</p>
    {people && <p className="d-people">{people}</p>}
  </section>;
}

type Board = { questions: PublicQuestion[]; settings: { open: boolean } };

/** Top questions with live votes; pinned question shown as "Now answering". */
function QaWall({ sessionId, qaUrl, title }: { sessionId: string; qaUrl: string; title: string }) {
  const { data } = usePoll<Board>(`/api/sessions/${sessionId}/qa`, 2000);
  const live = useMemo(() => sortQuestions((data?.questions ?? []).filter(q => q.status === "approved"), "top"), [data]);
  const pinned = live.find(q => q.pinned);
  const rest = live.filter(q => !q.pinned).slice(0, pinned ? 4 : 6);
  return <section className="d-qa">
    <div className="d-qa-main">
      <span className="d-eyebrow">Q&amp;A · {title}</span>
      {pinned && <div className="d-now"><span>Now answering</span><p>{pinned.text}</p><small>{pinned.name ?? "Anonymous"} · {pinned.votes} {pinned.votes === 1 ? "vote" : "votes"}</small></div>}
      <ol className="d-qlist">{rest.map(q => <li key={q.id}><span className="d-votes">{q.votes}</span><span><p>{q.text}</p><small>{q.name ?? "Anonymous"}</small></span></li>)}</ol>
      {!live.length && <p className="d-empty">No questions yet. Scan the code to ask the first one.</p>}
      {data && !data.settings.open && <p className="d-empty">Questions are closed.</p>}
    </div>
    <aside className="d-qa-side">
      <Qr value={qaUrl} size={300} label="QR code: ask a question" />
      <strong>Scan to ask and upvote</strong>
      <span>No sign-in needed</span>
    </aside>
  </section>;
}
