"use client";

import Link from "next/link";
import { activities, events, getEvent, getSession, isSampleProgramme, liveSessions, fmtTime, type Activity } from "@/lib/data";
import { useProgramme } from "@/components/programme";
import { continueListening, progressOf, usePlayer } from "@/components/player";
import { EventMark, SectionHeader, SampleNote } from "@/components/ui";
import { BellIcon, HeadphonesIcon, MegaphoneIcon, PauseIcon, PlayIcon, SlidesIcon, TranscriptIcon } from "@/components/icons";

export default function HomePage() {
  useProgramme(); // re-render when the programme changes
  usePlayer(); // and when recordings arrive or play
  return <main className="page">
    <header className="page-top">
      <h1>Home</h1>
      <Link href="/notifications" className="round-btn" aria-label="Notifications"><BellIcon />{activities.some(a => a.unread) && <i className="badge-dot" />}</Link>
    </header>
    <LiveNow />
    {continueListening().length > 0 && <ContinueListening />}
    {isSampleProgramme && <CalendarStrip />}
    {activities.length > 0 && <Activities />}
    {isSampleProgramme && <SampleNote />}
  </main>;
}

function LiveNow() {
  const live = liveSessions();
  return <section className="section">
    <SectionHeader title="Live now" sub={live.length ? `${live.length} ${live.length === 1 ? "session" : "sessions"} broadcasting` : "Nothing live right now"} />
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
      {events.filter(e => e.status === "upcoming").map(ev => <Link key={ev.slug} href={`/events/${ev.slug}`} className="ring-item">
        <span className="ring ring-idle"><EventMark event={ev} size={64} /></span>
        <span className="ring-label">{ev.shortTitle}</span>
        <span className="ring-sub">{ev.dateLabel}</span>
      </Link>)}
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

function CalendarStrip() {
  const days = [
    { d: 20, m: "Today", ids: ["innovation", "fintech"] },
    { d: 21, m: "Dec", ids: ["day2-keynote"] },
    { d: 22, m: "Dec", ids: ["day3-close"] },
    { d: 8, m: "Jan", ids: ["capital"] },
    { d: 14, m: "Jan", ids: ["ylf-open"] },
  ];
  return <section className="section">
    <SectionHeader title="Calendar" sub="Followed events" href="/calendar" />
    <div className="hscroll cal">
      {days.map((day, i) => <Link href="/calendar" key={i} className={i === 0 ? "cal-day today" : "cal-day"}>
        <div className="cal-top"><b>{day.d}</b><span>{day.m}</span></div>
        {day.ids.filter(id => getSession(id)).slice(0, 2).map(id => {
          const s = getSession(id)!; const ev = getEvent(s.eventSlug)!;
          return <div key={id} className="cal-ev"><EventMark event={ev} size={26} /><span>{ev.shortTitle}</span></div>;
        })}
      </Link>)}
    </div>
  </section>;
}

const activityIcon = (k: Activity["kind"]) => k === "recording" ? <HeadphonesIcon size={13} /> : k === "slides" ? <SlidesIcon size={13} /> : k === "transcript" ? <TranscriptIcon size={13} /> : <MegaphoneIcon size={13} />;

function Activities() {
  return <section className="section">
    <SectionHeader title={isSampleProgramme ? "Latest activities" : "Latest updates"} sub={isSampleProgramme ? "All followed events" : "From the organisers"} href="/notifications" />
    <ul className="list">
      {activities.map(a => {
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
