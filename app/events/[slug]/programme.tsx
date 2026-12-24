"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { addToPhoneCalendar, saveFile, shareLink } from "@/lib/native";
import { agoLabel, getEvent, isSampleProgramme, sessionsFor, speakersFor, speakers as allSpeakers, type SblEvent, type Session, quizForSession } from "@/lib/data";
import { bodyOf, ownerLabel } from "@/lib/bodies";
import { EventAttendance } from "@/components/venue";
import { realRecordings, usePlayer } from "@/components/player";
import { Avatar, EventMark, SampleNote, SectionHeader, StatusPill } from "@/components/ui";
import { ChevronLeft, ExternalIcon, HeadphonesIcon, QuestionIcon, SlidesIcon, SparkIcon, PlayIcon, ShareIcon } from "@/components/icons";

/** All-day calendar entry for the event's dates (.ics works with Apple, Google and Outlook calendars). */
async function addToCalendar(e: SblEvent) {
  const isos = e.days.map(d => d.iso).filter((x): x is string => Boolean(x)).sort();
  if (!isos.length) return;
  const end = new Date(isos[isos.length - 1]! + "T00:00:00Z"); end.setUTCDate(end.getUTCDate() + 1);
  const location = [e.venue, e.address].filter(Boolean).join(", "), description = e.description.slice(0, 500);
  if (await addToPhoneCalendar({ title: e.title, location, description, beginMs: Date.parse(isos[0]! + "T00:00:00Z"), endMs: end.getTime() })) return;
  const d = (x: string) => x.replace(/-/g, "");
  const esc = (t: string) => t.replace(/[\\;,]/g, m => "\\" + m).replace(/\n/g, "\\n");
  const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//NBA-SBL//App//EN", "BEGIN:VEVENT",
    `UID:${e.slug}@nbasbl-app`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`,
    `DTSTART;VALUE=DATE:${d(isos[0]!)}`, `DTEND;VALUE=DATE:${d(end.toISOString().slice(0, 10))}`,
    `SUMMARY:${esc(e.title)}`, `LOCATION:${esc(location)}`,
    `DESCRIPTION:${esc(description)}`, "END:VEVENT", "END:VCALENDAR"].join("\r\n");
  await saveFile(`${e.slug}.ics`, ics, "text/calendar");
}

const platformName = (s: Session) => s.platform === "zoom" ? "Zoom" : s.platform === "meet" ? "Google Meet" : "external link";

/** Enter or Space on a card that acts as a button (not on the links inside it). */
const onKey = (run: () => void) => (e: React.KeyboardEvent) => {
  if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); run(); }
};

export function Programme({ slug }: { slug: string }) {
  const router = useRouter();
  const event = getEvent(slug)!;
  const all = sessionsFor(slug);
  const [day, setDay] = useState(event.days[0].day);
  const [track, setTrack] = useState<string>("All");
  const { load, catalogueVersion } = usePlayer();
  // A session's replay: the sample's own link, else the newest uploaded recording linked to it.
  const replayOf = (s: Session) => { void catalogueVersion; return s.recordingId ?? realRecordings().find(r => r.sessionId === s.id)?.id; };
  // Over once organisers mark it ended or its last day has passed.
  const lastDay = event.days.map(d => d.iso).filter((x): x is string => Boolean(x)).sort().pop();
  const over = event.status === "ended" || Boolean(lastDay && lastDay < new Date().toLocaleDateString("en-CA"));
  const tracks = ["All", ...Array.from(new Set(all.map(s => s.track)))];
  const list = all.filter(s => s.day === day && (track === "All" || s.track === track));
  const live = all.find(s => s.status === "live");
  const liveQuiz = live ? quizForSession(live.id) : undefined;
  const ids = new Set(all.flatMap(s => s.speakerIds));
  const eventSpeakers = allSpeakers.filter(s => ids.has(s.id));

  const open = (s: Session) => {
    if (s.delivery === "external") { if (s.status === "live" && s.meetingUrl) window.open(s.meetingUrl, "_blank", "noopener"); return; }
    if (s.status === "live") { load(s.id); router.push(`/listen/${s.id}`); return; }
    const rec = replayOf(s);
    if (rec) router.push(`/listen/${rec}`);
  };

  return <main className="page">
    <header className="page-top compact">
      <button className="round-btn" onClick={() => router.back()} aria-label="Back"><ChevronLeft /></button>
      <button className="round-btn" aria-label="Share" onClick={() => shareLink(event.title, window.location.href)}><ShareIcon size={20} /></button>
    </header>

    <section className="event-hero">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {event.banner ? <img className="event-banner" src={`/api/slides/${event.banner}`} alt="" /> : <EventMark event={event} size={72} />}
      <span className="kicker"><Link href={`/bodies/${bodyOf(event).id}`}>{ownerLabel(event)}</Link> · {event.kind === "conference" ? "Conference" : "Webinar"} · {event.dateLabel}</span>
      <h1>{event.title}</h1>
      <p>{event.venue}</p>
      {isSampleProgramme ? <div className="hero-actions">
        <button className="btn primary">Follow</button>
        <button className="btn">Add to calendar</button>
      </div> : over ? <span className="state-tag ended">This event has ended{all.some(s => replayOf(s)) ? " · recordings below" : ""}</span> : <div className="hero-actions">
        {event.registrationUrl && <a className="btn primary" href={event.registrationUrl} target="_blank" rel="noopener noreferrer">Register</a>}
        {event.days.some(d => d.iso) && <button className="btn" onClick={() => addToCalendar(event)}>Add to calendar</button>}
      </div>}
    </section>

    {!isSampleProgramme && <EventAttendance slug={slug} over={over} />}

    {live && <section className="live-card" onClick={() => open(live)} onKeyDown={onKey(() => open(live))} role="button" tabIndex={0}>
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

    {(event.announcements?.length ?? 0) > 0 && <section className="section">
      <SectionHeader title="Updates" sub="From the organisers" />
      <ul className="updates">{[...event.announcements!].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.at - a.at).slice(0, 5).map(a => <li key={a.id} className={a.pinned ? "pinned" : ""}>
        <div className="update-top"><strong>{a.title}</strong><small>{a.pinned ? "Pinned" : agoLabel(a.at)}</small></div>
        {a.body && <p>{a.body}</p>}
        {a.url && <a href={a.url} target="_blank" rel="noopener noreferrer"><ExternalIcon size={13} /> Open link</a>}
      </li>)}</ul>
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
          const rec = s.status === "live" ? undefined : replayOf(s);
          const actionable = s.status === "live" || Boolean(rec);
          const status = over && s.status === "upcoming" ? "ended" : s.status; // a past event's sessions are over even if nobody marked them
          return <li key={s.id} className={`agenda-item ${status}`}>
            <div className="agenda-time"><b>{s.start}</b><small>{s.end}</small></div>
            <div className="agenda-line"><i /></div>
            <div className="agenda-body" onClick={() => open(s)} onKeyDown={actionable ? onKey(() => open(s)) : undefined} role={actionable ? "button" : undefined} tabIndex={actionable ? 0 : undefined}>
              <div className="agenda-head"><span className="track">{s.track}</span><StatusPill status={status} /></div>
              <h3>{s.title}</h3>
              {s.topic && <p>{s.topic}</p>}
              {s.description && <p className="agenda-desc">{s.description}</p>}
              <div className="agenda-foot">
                <span className="stack">{people.map(sp => <Avatar key={sp.id} speaker={sp} size={24} />)}</span>
                <small>{people.length ? people.map(sp => sp.name).join(", ") : s.room}</small>
                {s.delivery === "external" && <span className="mini-cta"><ExternalIcon size={12} />{platformName(s)}</span>}
              </div>
              {rec && <span className="btn small block replay-btn"><PlayIcon size={14} />Listen to the recording</span>}
              {s.slides.length > 0 && s.status !== "live" && <Link className="btn small block replay-btn" href={`/slides/${s.id}`} onClick={e => e.stopPropagation()}><SlidesIcon size={14} />View the slides</Link>}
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

    {event.description && <section className="section">
      <SectionHeader title="About" />
      <p className="body-text">{event.description}</p>
    </section>}
    <EventInfo event={event} />
    {isSampleProgramme && <SampleNote />}
  </main>;
}

/** Venue, attendance details, documents and sponsors (whatever the organisers filled in). */
function EventInfo({ event }: { event: SblEvent }) {
  const facts = [
    event.cpdPoints ? ["CPD", `${event.cpdPoints} ${event.cpdPoints === 1 ? "point" : "points"}`] : null,
    event.contactEmail ? ["Email", <a key="e" href={`mailto:${event.contactEmail}`}>{event.contactEmail}</a>] : null,
    event.contactPhone ? ["Phone", <a key="p" href={`tel:${event.contactPhone.replace(/\s/g, "")}`}>{event.contactPhone}</a>] : null,
  ].filter(Boolean) as [string, React.ReactNode][];
  const tiers = [...new Set((event.sponsors ?? []).map(s => s.tier))];
  return <>
    {(event.address || event.mapUrl) && <section className="section">
      <SectionHeader title="Venue" />
      <div className="info-card">
        <strong>{event.venue}</strong>
        {event.address && <p>{event.address}</p>}
        {event.mapUrl && <a className="btn small" href={event.mapUrl} target="_blank" rel="noopener noreferrer"><ExternalIcon size={14} />Open in Maps</a>}
        {event.rooms?.length ? <small className="muted">Rooms: {event.rooms.join(", ")}</small> : null}
      </div>
    </section>}
    {facts.length > 0 && <section className="section">
      <SectionHeader title="Good to know" />
      <dl className="facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    </section>}
    {(event.resources?.length ?? 0) > 0 && <section className="section">
      <SectionHeader title="Documents" />
      <ul className="list">{event.resources!.map(r => <li key={r.url + r.title}><a className="row" href={r.url} target="_blank" rel="noopener noreferrer">
        <span className="row-body"><strong>{r.title}</strong><span className="row-text">{r.url.replace(/^https:\/\/(www\.)?/, "").split("/")[0]}</span></span>
        <ExternalIcon size={16} />
      </a></li>)}</ul>
    </section>}
    {tiers.length > 0 && <section className="section">
      <SectionHeader title="Sponsors and partners" />
      {tiers.map(t => <div key={t} className="sponsor-tier"><small>{t}</small>
        <div className="sponsor-list">{event.sponsors!.filter(s => s.tier === t).map(s => s.url
          ? <a key={s.name} className="sponsor" href={s.url} target="_blank" rel="noopener noreferrer">{s.name}</a>
          : <span key={s.name} className="sponsor">{s.name}</span>)}</div>
      </div>)}
    </section>}
  </>;
}
