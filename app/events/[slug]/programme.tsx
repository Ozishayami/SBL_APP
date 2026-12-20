"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { getEvent, sessionsFor, speakersFor, speakers as allSpeakers, type Session } from "@/lib/data";
import { quizForSession } from "@/lib/interact/sample-quizzes";
import { usePlayer } from "@/components/player";
import { Avatar, EventMark, SampleNote, SectionHeader, StatusPill } from "@/components/ui";
import { ChevronLeft, ExternalIcon, HeadphonesIcon, QuestionIcon, SparkIcon, PlayIcon, ShareIcon } from "@/components/icons";

const platformName = (s: Session) => s.platform === "zoom" ? "Zoom" : s.platform === "meet" ? "Google Meet" : "external link";

export function Programme({ slug }: { slug: string }) {
  const router = useRouter();
  const event = getEvent(slug)!;
  const all = sessionsFor(slug);
  const [day, setDay] = useState(event.days[0].day);
  const [track, setTrack] = useState<string>("All");
  const { load } = usePlayer();
  const tracks = ["All", ...Array.from(new Set(all.map(s => s.track)))];
  const list = all.filter(s => s.day === day && (track === "All" || s.track === track));
  const live = all.find(s => s.status === "live");
  const liveQuiz = live ? quizForSession(live.id) : undefined;
  const ids = new Set(all.flatMap(s => s.speakerIds));
  const eventSpeakers = allSpeakers.filter(s => ids.has(s.id));

  const open = (s: Session) => {
    if (s.delivery === "external") { if (s.status === "live" && s.meetingUrl) window.open(s.meetingUrl, "_blank", "noopener"); return; }
    if (s.status === "live") { load(s.id); router.push(`/listen/${s.id}`); return; }
    if (s.recordingId) router.push(`/listen/${s.recordingId}`);
  };

  return <main className="page">
    <header className="page-top compact">
      <button className="round-btn" onClick={() => router.back()} aria-label="Back"><ChevronLeft /></button>
      <button className="round-btn" aria-label="Share"><ShareIcon size={20} /></button>
    </header>

    <section className="event-hero">
      <EventMark event={event} size={72} />
      <span className="kicker">{event.kind === "conference" ? "Conference" : "Webinar"} · {event.dateLabel}</span>
      <h1>{event.title}</h1>
      <p>{event.venue}</p>
      <div className="hero-actions">
        <button className="btn primary">Follow</button>
        <button className="btn">Add to calendar</button>
      </div>
    </section>

    {live && <section className="live-card" onClick={() => open(live)} role="button" tabIndex={0}>
      <div className="live-card-top"><StatusPill status="live" /><span>{live.start} – {live.end} · {live.room}</span></div>
      <h3>{live.title}</h3>
      <p>{speakersFor(live).map(s => s.name).join(", ")}</p>
      {live.delivery === "native"
        ? <span className="btn primary block"><HeadphonesIcon size={18} />Listen live</span>
        : <span className="btn primary block"><ExternalIcon size={18} />Join on {platformName(live)}</span>}
      <div className="live-card-links" onClick={e => e.stopPropagation()}>
        <Link href={`/sessions/${live.id}/qa`} className="chip"><QuestionIcon size={15} />Ask a question</Link>
        {liveQuiz && <Link href={`/play/${liveQuiz.id}`} className="chip"><SparkIcon size={15} />Live quiz</Link>}
      </div>
    </section>}

    <section className="section">
      <SectionHeader title="Programme" />
      {event.days.length > 1 && <div className="tabs" role="tablist">
        {event.days.map(d => <button key={d.day} role="tab" aria-selected={day === d.day} className={day === d.day ? "on" : ""} onClick={() => setDay(d.day)}>
          <b>{d.label}</b><small>{d.date}</small>
        </button>)}
      </div>}
      <div className="chips">
        {tracks.map(t => <button key={t} className={track === t ? "chip on" : "chip"} onClick={() => setTrack(t)}>{t}</button>)}
      </div>
      <ol className="agenda">
        {list.map(s => {
          const people = speakersFor(s);
          const actionable = s.status === "live" || Boolean(s.recordingId);
          return <li key={s.id} className={`agenda-item ${s.status}`}>
            <div className="agenda-time"><b>{s.start}</b><small>{s.end}</small></div>
            <div className="agenda-line"><i /></div>
            <div className="agenda-body" onClick={() => open(s)} role={actionable ? "button" : undefined} tabIndex={actionable ? 0 : undefined}>
              <div className="agenda-head"><span className="track">{s.track}</span><StatusPill status={s.status} /></div>
              <h3>{s.title}</h3>
              <p>{s.topic}</p>
              <div className="agenda-foot">
                <span className="stack">{people.map(sp => <Avatar key={sp.id} speaker={sp} size={24} />)}</span>
                <small>{people.length ? people.map(sp => sp.name).join(", ") : s.room}</small>
                {s.status === "ended" && s.recordingId && <span className="mini-cta"><PlayIcon size={12} />Replay</span>}
                {s.delivery === "external" && <span className="mini-cta"><ExternalIcon size={12} />{platformName(s)}</span>}
              </div>
            </div>
          </li>;
        })}
        {!list.length && <li className="empty">No sessions match this filter.</li>}
      </ol>
    </section>

    {eventSpeakers.length > 0 && <section className="section">
      <SectionHeader title="Speakers" sub={`${eventSpeakers.length} presenters`} />
      <div className="hscroll speakers">
        {eventSpeakers.map(s => <Link key={s.id} href={`/speakers/${s.id}`} className="speaker-tile">
          <Avatar speaker={s} size={64} /><strong>{s.name}</strong><small>{s.role}</small>
        </Link>)}
      </div>
    </section>}

    <section className="section">
      <SectionHeader title="About" />
      <p className="body-text">{event.description}</p>
    </section>
    <SampleNote />
  </main>;
}
