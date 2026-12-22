"use client";

import Link from "next/link";
import { activities, events, getEvent, getSession, isSampleProgramme, liveSessions, sessions, fmtTime, type Activity, type Session } from "@/lib/data";
import { library, topicId, topicsIn, upcomingEvents } from "@/lib/library";
import { bodiesWithContent, BodyMark, bodyCounts, DeckCard, EventCard, PaperRow, RecordingRow, recordingsIn } from "@/components/library";
import { useProgramme } from "@/components/programme";
import { continueListening, progressOf, usePlayer } from "@/components/player";
import { EventMark, SectionHeader, SampleNote } from "@/components/ui";
import { BellIcon, HeadphonesIcon, MegaphoneIcon, PauseIcon, PlayIcon, SlidesIcon, TranscriptIcon } from "@/components/icons";

const NEW_RECORDINGS = 5;

export default function HomePage() {
  useProgramme(); // re-render when the programme changes
  usePlayer(); // and when recordings arrive or play
  const live = liveSessions().filter(s => getEvent(s.eventSlug));
  const started = continueListening();
  const { decks, papers } = library(events, sessions);
  const recs = recordingsIn();
  const bodies = bodiesWithContent(), topics = topicsIn(events, sessions);
  const soon = upcomingEvents(events, new Date().toISOString().slice(0, 10));
  return <main className="page">
    <header className="page-top">
      <h1>Home</h1>
      <Link href="/notifications" className="round-btn" aria-label="Notifications"><BellIcon />{activities.some(a => a.unread) && <i className="badge-dot" />}</Link>
    </header>
    {live.length > 0 && <LiveNow live={live} />}
    {started.length > 0 && <ContinueListening />}
    {recs.length > 0 && <section className="section">
      <SectionHeader title="New recordings" href="/recordings" />
      <ul className="list">{recs.slice(0, NEW_RECORDINGS).map(r => <RecordingRow key={r.id} r={r} />)}</ul>
    </section>}
    {bodies.length > 0 && <section className="section">
      <SectionHeader title="Browse by body" href="/bodies" />
      <div className="hscroll cards">{bodies.map(b => <Link key={b.id} href={`/bodies/${b.id}`} className="body-tile"><BodyMark body={b} /><strong>{b.name}</strong><small>{bodyCounts(b.id).label}</small></Link>)}</div>
    </section>}
    {topics.length > 0 && <section className="section">
      <SectionHeader title="Browse by topic" />
      <div className="topic-chips">{topics.slice(0, 10).map(t => <Link key={t.area} href={`/topics/${topicId(t.area)}`} className="chip">{t.area}</Link>)}</div>
    </section>}
    {(decks.length > 0 || papers.length > 0) && <section className="section">
      <SectionHeader title={papers.length ? "Latest slides and papers" : "Latest slides"} />
      {decks.length > 0 && <div className="hscroll cards">{decks.slice(0, 8).map(s => <DeckCard key={s.id} session={s} />)}</div>}
      {papers.length > 0 && <ul className="list">{papers.slice(0, 4).map(p => <PaperRow key={p.event.slug + p.url + p.title} p={p} />)}</ul>}
    </section>}
    {soon.length > 0 && <section className="section">
      <SectionHeader title="Coming up" href="/calendar" />
      <div className="hscroll cards">{soon.slice(0, 8).map(e => <EventCard key={e.slug} event={e} />)}</div>
    </section>}
    {activities.length > 0 && <Activities />}
    {!bodies.length && !activities.length && <p className="empty home-empty">Nothing published yet. Events, recordings and slides will appear here.</p>}
    {isSampleProgramme && <SampleNote />}
  </main>;
}

function LiveNow({ live }: { live: Session[] }) {
  return <section className="section">
    <SectionHeader title="Live now" sub={`${live.length} ${live.length === 1 ? "session" : "sessions"} broadcasting`} />
    <div className="hscroll rings">
      {live.map(s => {
        const ev = getEvent(s.eventSlug)!;
        const href = s.delivery === "native" ? `/listen/${s.id}` : `/events/${ev.slug}`;
        return <Link key={s.id} href={href} className="ring-item">
          <span className="ring"><EventMark event={ev} size={64} /><span className="ring-badge">LIVE</span></span>
          <span className="ring-label">{ev.shortTitle}</span>
          <span className="ring-sub">{s.delivery === "external" ? (s.platform === "meet" ? "Meet" : s.platform === "zoom" ? "Zoom" : "Online") : "Audio"}</span>
        </Link>;
      })}
    </div>
  </section>;
}

function ContinueListening() {
  const { load, track, playing, toggle, position } = usePlayer();
  const items = continueListening();
  return <section className="section">
    <SectionHeader title="Continue listening" />
    <div className="hscroll cards">
      {items.map(r => {
        const ev = getEvent(r.eventSlug)!;
        const active = track?.id === r.id;
        const at = active ? position : progressOf(r);
        const pct = r.durationSec ? Math.min(1, at / r.durationSec) : 0;
        return <div key={r.id} className="listen-card">
          <EventMark event={ev} size={56} />
          <Link href={`/listen/${r.id}`} className="listen-text">
            <strong>{ev.shortTitle}</strong>
            <span><span className="chip-icons">{r.hasTranscript && <TranscriptIcon size={14} />}{getSession(r.sessionId)?.slides.length ? <SlidesIcon size={14} /> : null}</span>{r.title}</span>
            <small>{fmtTime(Math.max(0, r.durationSec - at))} left</small>
          </Link>
          <button className="progress-play" style={{ "--p": pct } as React.CSSProperties} onClick={() => active ? toggle() : load(r.id)} aria-label={active && playing ? "Pause" : `Play ${r.title}`}>
            {active && playing ? <PauseIcon size={16} /> : <PlayIcon size={16} />}
          </button>
        </div>;
      })}
    </div>
  </section>;
}

const activityIcon = (k: Activity["kind"]) => k === "recording" ? <HeadphonesIcon size={13} /> : k === "slides" ? <SlidesIcon size={13} /> : k === "transcript" ? <TranscriptIcon size={13} /> : <MegaphoneIcon size={13} />;

function Activities() {
  return <section className="section">
    <SectionHeader title={isSampleProgramme ? "Latest activities" : "Latest updates"} sub={isSampleProgramme ? "All followed events" : "From the organisers"} href="/notifications" />
    <ul className="list">
      {activities.slice(0, 5).map(a => {
        const ev = getEvent(a.eventSlug)!;
        return <li key={a.id}><Link href={`/events/${ev.slug}`} className="row">
          <span className="row-mark"><EventMark event={ev} size={44} /><span className="row-badge">{activityIcon(a.kind)}</span></span>
          <span className="row-body">
            <span className="row-title"><strong>{ev.shortTitle}</strong><small>{a.ago}{a.unread && <i className="unread" />}</small></span>
            <span className="row-text">{a.label} • {a.title}</span>
          </span>
        </Link></li>;
      })}
    </ul>
  </section>;
}
