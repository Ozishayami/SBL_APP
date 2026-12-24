"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { sessions } from "@/lib/data";
import { BrandLogo, fetchMe, markOnboarded, onboardedHere, useMe, type Me } from "./auth";
import { OPTION_CLASS, OPTION_SHAPES } from "./interact";
import { useProgramme } from "./programme";
import { ChevronLeft, PlayIcon, QuestionIcon, SearchIcon, SlidesIcon, SparkIcon, TranscriptIcon, HeadphonesIcon, CalendarIcon } from "./icons";

/* Member onboarding: after the first sign-in a member sets up their profile
   (/onboarding), then can take a short tour of the app (/welcome, also from Profile). */

// Never redirected to onboarding: sign-in, onboarding and tour, open Q&A, projector, quiz play, organiser dashboard.
const NO_GATE = /^\/(signin|join|onboarding|welcome|display|play|organiser)(\/|$)|^\/sessions\/[^/]+\/qa$/;

type Step = { id: string; eyebrow: string; title: string; body: string; art: React.ReactNode };

function steps(me: Me, speaking: boolean): Step[] {
  const first = me.name.split(/\s+/)[0] || me.name;
  const list: Step[] = [
    { id: "welcome", eyebrow: "Welcome", title: `Hello, ${first}`, body: "Everything for SBL conferences in one place: the programme, live sessions, transcripts, slides, Q&A and quizzes. Here's a quick tour.", art: <WelcomeArt /> },
    { id: "programme", eyebrow: "Programme", title: "Find your sessions", body: "Home shows what's live and what's next. Open an event for its full programme and speakers, or use Explore to search events, sessions and speakers.", art: <ProgrammeArt /> },
    { id: "listen", eyebrow: "Live audio", title: "Listen from anywhere", body: "Tap a live session to listen. The mini player keeps playing while you browse the app. Ended sessions become recordings you can replay.", art: <ListenArt /> },
    { id: "transcript", eyebrow: "Transcripts", title: "Read along", body: "Captions appear as people speak. Search a transcript, and in recordings tap any line to jump the audio there. Speaker names are added after the session.", art: <TranscriptArt /> },
    { id: "slides", eyebrow: "Slides", title: "Follow the slides", body: "When a speaker's slides are live, they appear in the player and turn as the presenter moves on. Swipe back to any slide, then tap Follow presenter to catch up.", art: <SlidesArt /> },
    { id: "highlights", eyebrow: "Bookmarks", title: "Keep the key moments", body: "Select words in a transcript and tap Highlight. They're kept in Profile → Bookmarks with a link back to that moment. Bookmarks are saved on this phone.", art: <HighlightArt /> },
    { id: "qa", eyebrow: "Q&A", title: "Ask the panel", body: "Open Q&A from the player. Ask with your name or anonymously, and upvote the questions you want answered. The one being answered is pinned at the top.", art: <QaArt /> },
    { id: "quiz", eyebrow: "Live quizzes", title: "Play along", body: "When a quiz runs, a Live quiz card appears in the player. Answer on your phone: right answers score more the faster you are. The leaderboard shows on the venue screen.", art: <QuizArt /> },
  ];
  if (speaking) list.push({ id: "speaker", eyebrow: "For speakers", title: "Present from your phone", body: "You're listed as a speaker. Open Profile → My sessions as speaker to upload your slides as a PDF and move through them from your phone. Organisers decide when they go live to the room.", art: <SpeakerArt /> });
  list.push({ id: "done", eyebrow: "All set", title: "You're ready", body: "You can replay this tour any time from Profile → App tour, and update your details from Profile → Edit profile.", art: <DoneArt /> });
  return list;
}

/** The tour itself. `overlay` covers the app; otherwise it fills the page (/welcome). */
export function Tour({ me, onDone, overlay = false }: { me: Me; onDone: () => void; overlay?: boolean }) {
  useProgramme(); // re-render when the programme loads (speaker step)
  const speaking = sessions.some(s => s.speakerIds?.includes(me.id));
  const list = useMemo(() => steps(me, speaking), [me, speaking]);
  const [i, setI] = useState(0);
  const last = i === list.length - 1;
  const step = list[i]!;
  const go = useCallback((n: number) => setI(Math.max(0, Math.min(list.length - 1, n))), [list.length]);
  const finish = onDone;
  const titleRef = useRef<HTMLHeadingElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => { titleRef.current?.focus({ preventScroll: true }); }, [i]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") go(i + 1);
      else if (e.key === "ArrowLeft") go(i - 1);
      else if (e.key === "Escape") finish();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [i, go, finish, overlay]);

  return <div className={`tour${overlay ? " overlay" : ""}`} role={overlay ? "dialog" : undefined} aria-modal={overlay || undefined} aria-labelledby="tour-title"
    onTouchStart={e => { const t = e.touches[0]!; touch.current = { x: t.clientX, y: t.clientY }; }}
    onTouchEnd={e => {
      const s = touch.current; touch.current = null; if (!s) return;
      const t = e.changedTouches[0]!; const dx = t.clientX - s.x;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(t.clientY - s.y)) go(i + (dx < 0 ? 1 : -1));
    }}>
    <header className="tour-top">
      {i > 0 ? <button className="round-btn" onClick={() => go(i - 1)} aria-label="Previous"><ChevronLeft /></button> : <span className="round-btn ghost" aria-hidden />}
      <span className="tour-dots" aria-hidden>{list.map((s, k) => <i key={s.id} className={k === i ? "on" : k < i ? "past" : ""} />)}</span>
      {!last ? <button className="tour-skip" onClick={finish}>Skip</button> : <span className="tour-skip" aria-hidden />}
    </header>
    <div className="tour-stage" key={step.id}>
      <div className="tour-art" aria-hidden>{step.art}</div>
      <p className="tour-eyebrow">{step.eyebrow}</p>
      <h1 id="tour-title" className="tour-title" ref={titleRef} tabIndex={-1}>{step.title}</h1>
      <p className="tour-body">{step.body}</p>
    </div>
    <p className="sr-only" aria-live="polite">Step {i + 1} of {list.length}</p>
    <footer className="tour-foot">
      <button className="btn primary block" onClick={() => last ? finish() : go(i + 1)}>{i === 0 ? "Take the tour" : last ? "Start exploring" : "Next"}</button>
    </footer>
  </div>;
}

/** Sends a signed-in member who hasn't set up their profile to /onboarding first. */
export function Onboarding({ signedIn }: { signedIn: boolean }) {
  const path = usePathname();
  const router = useRouter();
  const me = useMe();
  useEffect(() => {
    // Staff accounts have no attendee profile. Only an explicit "not onboarded" counts: if the
    // account couldn't be read, don't gate.
    if (!signedIn || !me || me.onboarded !== false || me.role === "organiser" || NO_GATE.test(path)) return;
    if (onboardedHere(me.id)) return;
    let stop = false;
    // `me` was fetched when the app opened; the member may have finished since. Check again first.
    fetchMe().then(fresh => {
      if (stop || !fresh || fresh.onboarded !== false) { if (fresh?.onboarded) markOnboarded(fresh.id); return; }
      router.replace(`/onboarding?next=${encodeURIComponent(path + window.location.search)}`);
    });
    return () => { stop = true; };
  }, [signedIn, me, path, router]);
  return null;
}

/* ---------- Illustrations: small pieces of the real UI ---------- */

function WelcomeArt() {
  return <div className="art-welcome">
    <BrandLogo height={52} />
    <div className="art-chips">
      <span><CalendarIcon size={15} /> Programme</span><span><HeadphonesIcon size={15} /> Live audio</span>
      <span><TranscriptIcon size={15} /> Transcripts</span><span><SlidesIcon size={15} /> Slides</span>
      <span><QuestionIcon size={15} /> Q&amp;A</span><span><SparkIcon size={15} /> Quizzes</span>
    </div>
  </div>;
}

function ProgrammeArt() {
  return <div className="art-card art-stack">
    <div className="art-search"><SearchIcon size={16} /> Events, sessions, speakers</div>
    <div className="art-row"><span className="art-mark">SBL</span><span className="art-lines"><b>Company law update</b><small>10:00 · Main hall</small></span><span className="pill pill-live"><i className="live-dot" /> Live</span></div>
    <div className="art-row"><span className="art-mark alt">SBL</span><span className="art-lines"><b>Capital markets panel</b><small>11:30 · Main hall</small></span><span className="pill">11:30</span></div>
  </div>;
}

function ListenArt() {
  return <div className="art-card art-stack">
    <div className="art-wave" >{Array.from({ length: 28 }, (_, k) => <i key={k} style={{ height: `${20 + Math.round(Math.abs(Math.sin(k * 1.7)) * 70)}%` }} />)}</div>
    <div className="mini art-mini">
      <span className="art-mark">SBL</span>
      <span className="mini-text"><strong>Company law update</strong><small><i className="live-dot" /> Live · Annual Conference</small></span>
      <span className="mini-btn"><PlayIcon size={18} /></span>
    </div>
  </div>;
}

function TranscriptArt() {
  return <div className="art-card art-text">
    <span className="pill pill-live"><i className="live-dot" /> Live</span>
    <p>Good morning and welcome to the company law update. Today we look at <span className="art-now">beneficial</span> <em>ownership…</em></p>
  </div>;
}

function SlidesArt() {
  return <div className="art-card art-stack">
    <div className="art-slide"><small>NBA-SBL</small><b>Beneficial ownership</b><i /><i /><i className="short" /></div>
    <span className="art-follow">Following presenter</span>
  </div>;
}

function HighlightArt() {
  return <div className="art-card art-text">
    <p>Companies must keep a <mark>register of persons with significant control</mark> and file it with the CAC.</p>
    <div className="art-hlbar"><span className="btn small">Copy</span><span className="btn small primary">Highlight</span></div>
  </div>;
}

function QaArt() {
  return <div className="art-card art-stack">
    <div className="art-q now"><small>Now answering</small><span>How will the new rules affect SMEs?</span><b>▲ 42</b></div>
    <div className="art-q"><span>Is there a deadline for existing companies?</span><b className="on">▲ 18</b></div>
    <div className="art-q"><span>Will filings be public?</span><b>▲ 7</b></div>
  </div>;
}

function QuizArt() {
  return <div className="art-card art-stack">
    <div className="art-quiz-q"><span>Which body registers companies?</span><b>12</b></div>
    <div className="art-quiz">{["SEC", "CAC", "CBN", "NDIC"].map((o, k) => <span key={o} className={`art-opt ${OPTION_CLASS[k]}`}><i>{OPTION_SHAPES[k]}</i>{o}</span>)}</div>
  </div>;
}

function SpeakerArt() {
  return <div className="art-card art-stack">
    <div className="art-slide"><small>Slide 3 of 12</small><b>Key changes in 2027</b><i /><i className="short" /></div>
    <div className="art-clicker"><span className="btn">‹ Back</span><span className="pill pill-live">Live</span><span className="btn primary">Next ›</span></div>
  </div>;
}

function DoneArt() {
  return <div className="art-done"><svg viewBox="0 0 24 24" width="44" height="44" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg></div>;
}
