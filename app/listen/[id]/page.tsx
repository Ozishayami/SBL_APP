"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { fmtTime, getEvent, sampleSegments, SAMPLE_LOOP, speakersFor, quizForSession } from "@/lib/data";
import { displayFor, useLabelledSegments, useSpeakerLabels } from "@/components/speaker-labels";
import { readAlongTop } from "@/lib/read-along";
import { toParagraphs } from "@/lib/transcript/model";
import { buildReplay, stateAt } from "@/lib/transcript/replay";

const REPLAY = buildReplay(sampleSegments);
import { usePlayer, resolveTrack, isReal } from "@/components/player";
import { useHighlights } from "@/components/bookmarks";
import { api, usePoll } from "@/components/interact";
import { sortQuestions, type PublicQuestion } from "@/lib/interact/qa";
import type { AnswerSpot } from "@/lib/transcript/qa-match";
import { useTrackTranscript } from "@/components/transcript-source";
import { useDisplay } from "@/components/display";
import { PollCard } from "@/components/poll";
import { sawSlide } from "@/lib/usage";
import { SlideImage } from "@/components/slides";
import { useProgramme } from "@/components/programme";
import { useLiveCaptions } from "@/components/live-captions";
import { Avatar, EventMark } from "@/components/ui";
import { Back15, ChevronDown, ChevronLeft, ChevronRight, Fwd15, ListIcon, BookmarkIcon, PauseIcon, PlayIcon, SparkIcon } from "@/components/icons";

type View = "cover" | "slides" | "qa" | "speakers";
const VIEWS: View[] = ["cover", "slides", "qa", "speakers"];

export default function PlayerPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const p = usePlayer();
  const [view, setView] = useState<View>("cover");
  const [more, setMore] = useState(false); // full description
  const hl = useHighlights();
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 2500); return () => clearTimeout(t); }, [toast]);
  const [slideWanted, setSlide] = useState(0);
  const [follow, setFollow] = useState(true); // live: follow the slide on the venue screen

  // Uploaded recordings arrive a moment after the page opens: attach the player once they do.
  useEffect(() => { if (p.track?.id !== id && resolveTrack(id)) p.load(id, false); }, [id, p.catalogueVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  // A recording added since the app was opened isn't in the list yet.
  useEffect(() => { if (!resolveTrack(id)) p.refreshRecordings(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Opened from a bookmark with ?t=<seconds>: start playback there (recordings only).
  const ready = p.track?.id === id;
  useEffect(() => {
    if (!ready || p.track?.kind !== "recording") return;
    const t = Number(new URLSearchParams(window.location.search).get("t"));
    if (Number.isFinite(t) && t > 0) p.seek(t);
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  const track = p.track?.id === id ? p.track : resolveTrack(id);
  const live = track?.kind === "live";
  const source = useTrackTranscript(track);
  const captions = useLiveCaptions(live ? track?.session.id : undefined);
  const realLive = live && captions.active; // real captions from the venue; otherwise sample text
  const clock = realLive ? captions.end : source.sample ? p.position % SAMPLE_LOOP : p.position;
  const { labels } = useSpeakerLabels(track?.session.id, live ? 10000 : 0);
  const labelled = useLabelledSegments(realLive ? captions.segments : live && source.sample ? stateAt(REPLAY, clock) : source.segments, labels);
  const { refresh } = useProgramme();
  useEffect(() => { // live: pick up slides as soon as organisers make them live
    if (!live) return;
    const t = setInterval(() => { if (!document.hidden) refresh(false); }, 15_000);
    return () => clearInterval(t);
  }, [live, refresh]);
  const { state: screen } = useDisplay(live && view === "slides" ? track?.session.id : undefined, 3000);
  const presenterSlide = screen?.slide;
  useEffect(() => { if (follow && presenterSlide !== undefined) setSlide(presenterSlide); }, [follow, presenterSlide]);
  // A slide counts as viewed after two seconds on screen.
  const deck = track?.session.slides.length ?? 0, sid = track?.session.id;
  useEffect(() => {
    if (view !== "slides" || !deck || !sid) return;
    const t = setTimeout(() => { if (!document.hidden) sawSlide(sid, Math.min(slideWanted, deck - 1)); }, 2000);
    return () => clearTimeout(t);
  }, [view, deck, sid, slideWanted]);
  const go = (to: number) => { setSlide(to); if (live) setFollow(to === presenterSlide); };
  if (!track) return <main className="page"><p className="empty">This session has no audio available.</p><Link href="/" className="btn">Go home</Link></main>;

  const event = getEvent(track.session.eventSlug)!;
  const people = speakersFor(track.session);
  const slides = track.session.slides;
  const slide = Math.min(slideWanted, Math.max(0, slides.length - 1)); // the deck may have been replaced by a shorter one
  const quiz = live ? quizForSession(track.session.id) : undefined;
  const pct = track.duration ? Math.min(100, (p.position / track.duration) * 100) : 0;
  const paras = toParagraphs(labelled.segments);
  const current = paras.reduce<(typeof paras)[number] | undefined>((acc, para) => para.start <= clock ? para : acc, undefined) ?? paras[0];
  const currentSpeaker = current ? displayFor(labelled.who(current.speaker)) : null;
  const description = track.session.description?.trim() || event.description;
  const shown: View = view === "slides" && !slides.length ? "cover" : view;

  // Bookmark this moment: what was said in the last ~15 seconds goes to Bookmarks.
  const savedHere = hl.list.find(h => h.trackId === track.id && h.start <= clock + 1 && h.end >= clock - 15);
  const bookmark = () => {
    if (savedHere) { hl.remove(savedHere.id); setToast("Bookmark removed"); return; }
    const words = labelled.segments.flatMap(sg => sg.words.map(w => ({ ...w, sp: sg.speaker }))).filter(w => w.start >= clock - 15 && w.start <= clock + 1);
    const start = words[0]?.start ?? Math.max(0, clock - 15), end = words.at(-1)?.end ?? clock;
    const textFor = (a: number, b: number) => labelled.segments.flatMap(sg => sg.words).filter(w => w.start >= a - 0.01 && w.end <= b + 0.01).map(w => w.text).join(" ");
    const ok = hl.add({ trackId: track.id, sessionId: track.session.id, start, end,
      text: words.length ? words.map(w => w.text).join(" ") : `Moment at ${fmtTime(p.position)}`,
      speaker: [...new Set(words.map(w => displayFor(labelled.who(w.sp)).name))].join(" & ") }, textFor);
    setToast(ok ? "Moment saved to Bookmarks" : "Couldn't save on this device");
  };

  return <main className="player">
    <header className="player-top">
      <button className="round-btn ghost" onClick={() => router.back()} aria-label="Close player"><ChevronDown /></button>
      <div className="player-top-title"><small>{live ? "Live from" : "Playing from"}</small><strong>{event.shortTitle}</strong></div>
      <button className={savedHere ? "round-btn ghost on" : "round-btn ghost"} onClick={bookmark} aria-pressed={Boolean(savedHere)} aria-label={savedHere ? "Remove bookmark" : "Bookmark this moment"}><BookmarkIcon filled={Boolean(savedHere)} /></button>
    </header>

    <div className="seg four" role="tablist" style={{ "--i": VIEWS.indexOf(shown) } as React.CSSProperties}>
      <i className="glider" aria-hidden />
      {VIEWS.map(v => <button key={v} role="tab" aria-selected={shown === v} className={shown === v ? "on" : ""} onClick={() => setView(v)} disabled={v === "slides" && !slides.length}>
        {v === "cover" ? "Session" : v === "slides" ? "Slides" : v === "qa" ? "Q&A" : "Speakers"}
      </button>)}
    </div>

    {shown === "qa" ? <QaPane sessionId={track.session.id} recordingId={isReal(track.recording) ? track.id : null} />
    : shown === "speakers" ? <div className="player-pane" role="tabpanel" aria-label="Speakers">
      {people.length ? <ul className="pane-people">{people.map(sp => <li key={sp.id}><Link href={`/speakers/${sp.id}`}>
        <Avatar speaker={sp} size={44} />
        <span><strong>{sp.name}</strong><small>{[sp.role, sp.organization].filter(Boolean).join(" · ")}</small></span>
        <ChevronRight size={16} />
      </Link></li>)}</ul> : <p className="empty">No speakers listed for this session.</p>}
    </div>
    : shown === "cover" ? <div className={event.banner ? "artwork has-banner" : "artwork"} style={event.banner ? { backgroundImage: `url(/api/slides/${event.banner})` } : undefined}>
      {!event.banner && <EventMark event={event} size={132} />}
      {live && (p.offline ? <span className="art-live off">OFF AIR</span> : <span className="art-live"><i className="live-dot" />LIVE</span>)}
    </div> : <div className="slide-stage">
      {slides[slide].image ? <div className="slide-card image">
        <SlideImage slide={slides[slide]} />
        <span className="slide-num">{slide + 1} / {slides.length}</span>
      </div> : <div className="slide-card">
        <span className="slide-eyebrow">{track.session.title.toUpperCase()} · SAMPLE</span>
        <h3>{slides[slide].title}</h3>
        <p>{slides[slide].body}</p>
        <div className="slide-tags">{slides[slide].highlights.map(h => <span key={h}>{h}</span>)}</div>
        <span className="slide-num">{slide + 1} / {slides.length}</span>
      </div>}
      <div className="slide-nav">
        <button onClick={() => go(Math.max(0, slide - 1))} disabled={slide === 0} aria-label="Previous slide"><ChevronLeft size={18} /></button>
        {live
          ? <button className={`slide-follow${follow ? " on" : ""}`} aria-pressed={follow} onClick={() => setFollow(f => !f)}>{follow ? "Following presenter" : "Follow presenter"}</button>
          : <span>{`Slide ${slide + 1}`}</span>}
        <button onClick={() => go(Math.min(slides.length - 1, slide + 1))} disabled={slide === slides.length - 1} aria-label="Next slide"><ChevronRight size={18} /></button>
      </div>
    </div>}

    <section className="player-meta">
      <h1>{track.title}</h1>
      {description && <p className={more ? "desc open" : "desc"} onClick={() => setMore(m => !m)}>{description}</p>}
    </section>

    <div className="scrubber">
      {live ? <div className="live-bar"><span style={{ width: "100%" }} /></div>
        : <input type="range" min={0} max={track.duration} step={1} value={p.position} onChange={e => p.seek(Number(e.target.value))} style={{ "--pct": `${pct}%` } as React.CSSProperties} aria-label="Seek" />}
      <div className="scrub-times">
        <span>{fmtTime(p.position)}</span>
        {live ? <span className="live-tag"><i className="live-dot" />LIVE</span> : <span>-{fmtTime(track.duration - p.position)}</span>}
      </div>
    </div>

    <div className="transport">
      <button className="rate" onClick={p.cycleRate} aria-label="Playback speed" disabled={live}>{p.rate}×</button>
      <button onClick={() => p.skip(-15)} aria-label="Back 15 seconds" disabled={live}><Back15 size={30} /></button>
      <button className="play-big" onClick={p.toggle} disabled={p.offline} aria-label={p.playing ? "Pause" : "Play"}>{p.playing ? <PauseIcon size={30} /> : <PlayIcon size={30} />}</button>
      <button onClick={() => p.skip(15)} aria-label="Forward 15 seconds" disabled={live}><Fwd15 size={30} /></button>
      <Link href={`/events/${event.slug}`} className="rate" aria-label="Programme"><ListIcon size={18} /></Link>
    </div>

    {quiz && <Link href={`/play/${quiz.id}`} className="quiz-banner"><SparkIcon size={18} /><span><strong>Live quiz</strong><small>{quiz.title}</small></span><span className="btn small primary">Join</span></Link>}

    <PollCard sessionId={track.session.id} />

    <Link href={`/listen/${id}/transcript`} className="peek">
      <div className="peek-head"><strong>{live ? "Live transcript" : "Transcript"}</strong><span>Open <ChevronRight size={14} /></span></div>
      {current && currentSpeaker ? <>
        <div className="peek-speaker"><Avatar speaker={currentSpeaker} size={22} /><span>{currentSpeaker.name}</span></div>
        <PeekText key={current.start} words={current.words} clock={clock} />
      </> : <p>{live ? "Waiting for the speaker…" : "The transcript appears here once it's ready."}</p>}
    </Link>

    {toast && <div className="hl-toast bottom" role="status">{toast}{toast.startsWith("Moment") && <Link href="/profile?tab=bookmarks">View</Link>}</div>}

    {p.offline && <p className="offline-note">The broadcast hasn&apos;t started yet. Audio will play here as soon as the venue goes live.</p>}
    {p.simulated && <p className="sample-note">Preview playback — no audio stream is connected. Sample content.</p>}
  </main>;
}

/** The transcript preview reads along with the audio: spoken words light up and the box scrolls with them. */
function PeekText({ words, clock }: { words: { text: string; start: number }[]; clock: number }) {
  const box = useRef<HTMLDivElement | null>(null);
  const goal = useRef(0); // where the box is heading: a smooth scroll restarted on every word never arrives
  const now = words.reduce((acc, w, j) => w.start <= clock ? j : acc, -1);
  useEffect(() => {
    const b = box.current; const el = b?.querySelector<HTMLElement>("span.now");
    if (!b || !el) { if (b && now < 0) b.scrollTop = goal.current = 0; return; }
    const line = parseFloat(getComputedStyle(el).lineHeight) || 22;
    const top = readAlongTop(el.getBoundingClientRect().top, b.getBoundingClientRect().top, b.scrollTop, line);
    if (Math.abs(goal.current - top) > line / 2) { goal.current = top; b.scrollTo({ top, behavior: "smooth" }); }
  }, [now, words.length]);
  return <div className="peek-text" ref={box}><p>{words.map((w, j) => <span key={j} className={j === now ? "now spoken" : j < now ? "spoken" : undefined}>{w.text} </span>)}</p></div>;
}

/** Session Q&A inside the player. Answered questions jump to where the answer is in the transcript. */
function QaPane({ sessionId, recordingId }: { sessionId: string; recordingId: string | null }) {
  const router = useRouter();
  const { data } = usePoll<{ questions: PublicQuestion[] }>(`/api/sessions/${sessionId}/qa`, 10_000);
  const list = useMemo(() => sortQuestions(data?.questions ?? [], "top"), [data]);
  const [answers, setAnswers] = useState<Record<string, AnswerSpot>>({});
  const count = list.length;
  useEffect(() => {
    if (!recordingId || !count) return; // nothing asked: nothing to look for
    let off = false;
    api<{ answers: AnswerSpot[] }>(`/api/recordings/${recordingId}/answers`).then(r => {
      if (!off && r.ok) setAnswers(Object.fromEntries(r.data.answers.map(a => [a.questionId, a])));
    });
    return () => { off = true; };
  }, [recordingId, count]);

  return <div className="player-pane" role="tabpanel" aria-label="Questions">
    {!data ? <p className="empty">Loading…</p> : !list.length ? <p className="empty">No questions were asked in this session.</p> :
      <ul className="pane-qa">{list.map(q => {
        const a = answers[q.id];
        return <li key={q.id}>
          <p>{q.text}</p>
          <div className="qa-meta">
            <span>{q.name ?? "Anonymous"}</span>
            <span>{q.votes} vote{q.votes === 1 ? "" : "s"}</span>
            {!a && q.status === "answered" && <span className="qa-badge answered">Answered</span>}
          </div>
          {a && <button className="answer-jump" onClick={() => router.push(`/listen/${recordingId}/transcript?t=${Math.floor(a.askedAt)}&e=${Math.ceil(a.answerEnd)}`)}>
            <PlayIcon size={12} />Answered · {fmtTime(a.askedAt)}<span>Read the answer</span>
          </button>}
        </li>;
      })}</ul>}
    <Link href={`/sessions/${sessionId}/qa`} className="btn small block pane-ask">Ask or upvote a question</Link>
  </div>;
}
