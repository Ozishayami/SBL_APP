"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { fmtTime, getEvent, sampleSegments, SAMPLE_LOOP, speakersFor, quizForSession } from "@/lib/data";
import { displayFor, useLabelledSegments, useSpeakerLabels } from "@/components/speaker-labels";
import { toParagraphs } from "@/lib/transcript/model";
import { buildReplay, stateAt } from "@/lib/transcript/replay";

const REPLAY = buildReplay(sampleSegments);
import { usePlayer, resolveTrack } from "@/components/player";
import { useTrackTranscript } from "@/components/transcript-source";
import { useDisplay } from "@/components/display";
import { PollCard } from "@/components/poll";
import { SlideImage } from "@/components/slides";
import { useProgramme } from "@/components/programme";
import { useLiveCaptions } from "@/components/live-captions";
import { Avatar, EventMark } from "@/components/ui";
import { Back15, ChevronDown, ChevronLeft, ChevronRight, Fwd15, ListIcon, MoreIcon, PauseIcon, PlayIcon, QuestionIcon, SlidesIcon, SparkIcon, TranscriptIcon, UserIcon } from "@/components/icons";

export default function PlayerPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const p = usePlayer();
  const [view, setView] = useState<"cover" | "slides">("cover");
  const [slide, setSlide] = useState(0);
  const [follow, setFollow] = useState(true); // live: follow the slide on the venue screen

  // Uploaded recordings arrive a moment after the page opens: attach the player once they do.
  useEffect(() => { if (p.track?.id !== id && resolveTrack(id)) p.load(id, false); }, [id, p.catalogueVersion]); // eslint-disable-line react-hooks/exhaustive-deps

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
  const labelled = useLabelledSegments(realLive ? captions.segments : live ? stateAt(REPLAY, clock) : source.segments, labels);
  const { refresh } = useProgramme();
  useEffect(() => { // live: pick up slides as soon as organisers make them live
    if (!live) return;
    const t = setInterval(() => { if (!document.hidden) refresh(false); }, 15_000);
    return () => clearInterval(t);
  }, [live, refresh]);
  const { state: screen } = useDisplay(live && view === "slides" ? track?.session.id : undefined, 3000);
  const presenterSlide = screen?.slide;
  useEffect(() => { if (follow && presenterSlide !== undefined) setSlide(presenterSlide); }, [follow, presenterSlide]);
  const go = (to: number) => { setSlide(to); if (live) setFollow(to === presenterSlide); };
  if (!track) return <main className="page"><p className="empty">This session has no audio available.</p><Link href="/" className="btn">Go home</Link></main>;

  const event = getEvent(track.session.eventSlug)!;
  const people = speakersFor(track.session);
  const slides = track.session.slides;
  const quiz = live ? quizForSession(track.session.id) : undefined;
  const pct = (p.position / track.duration) * 100;
  const paras = toParagraphs(labelled.segments);
  const current = paras.reduce<(typeof paras)[number] | undefined>((acc, para) => para.start <= clock ? para : acc, undefined) ?? paras[0];
  const currentSpeaker = current ? displayFor(labelled.who(current.speaker)) : null;

  return <main className="player">
    <header className="player-top">
      <button className="round-btn ghost" onClick={() => router.back()} aria-label="Close player"><ChevronDown /></button>
      <div className="player-top-title"><small>{live ? "Live from" : "Playing from"}</small><strong>{event.shortTitle}</strong></div>
      <button className="round-btn ghost" aria-label="More options"><MoreIcon /></button>
    </header>

    <div className="seg" role="tablist" style={{ "--i": view === "slides" && slides.length ? 1 : 0 } as React.CSSProperties}>
      <i className="glider" aria-hidden />
      <button role="tab" aria-selected={view === "cover"} className={view === "cover" ? "on" : ""} onClick={() => setView("cover")}>Session</button>
      <button role="tab" aria-selected={view === "slides"} className={view === "slides" ? "on" : ""} onClick={() => setView("slides")} disabled={!slides.length}>Slides{slides.length ? ` · ${slides.length}` : ""}</button>
    </div>

    {view === "cover" || !slides.length ? <div className={event.banner ? "artwork has-banner" : "artwork"} style={event.banner ? { backgroundImage: `url(/api/slides/${event.banner})` } : undefined}>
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
      <p>{people.length ? people.map(s => s.name).join(", ") : event.title}</p>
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

    <div className="player-actions">
      <Link href={`/listen/${id}/transcript`}><TranscriptIcon size={20} /><span>Transcript</span></Link>
      <button onClick={() => setView("slides")} disabled={!slides.length}><SlidesIcon size={20} /><span>Slides</span></button>
      <Link href={`/sessions/${track.session.id}/qa`}><QuestionIcon size={20} /><span>Q&amp;A</span></Link>
      <Link href={people[0] ? `/speakers/${people[0].id}` : `/events/${event.slug}`}><UserIcon size={20} /><span>Speakers</span></Link>
    </div>

    {quiz && <Link href={`/play/${quiz.id}`} className="quiz-banner"><SparkIcon size={18} /><span><strong>Live quiz</strong><small>{quiz.title}</small></span><span className="btn small primary">Join</span></Link>}

    <PollCard sessionId={track.session.id} />

    <Link href={`/listen/${id}/transcript`} className="peek">
      <div className="peek-head"><strong>{live ? "Live transcript" : "Transcript"}</strong><span>Open <ChevronRight size={14} /></span></div>
      {current && currentSpeaker ? <>
        <div className="peek-speaker"><Avatar speaker={currentSpeaker} size={22} /><span>{currentSpeaker.name}</span></div>
        <p>{current.words.map(w => w.text).join(" ")}</p>
      </> : <p>Waiting for the speaker…</p>}
    </Link>

    {p.offline && <p className="offline-note">The broadcast hasn&apos;t started yet. Audio will play here as soon as the venue goes live.</p>}
    {p.simulated && <p className="sample-note">Preview playback — no audio stream is connected. Sample content.</p>}
  </main>;
}
