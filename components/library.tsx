"use client";

import Link from "next/link";
import { useLayoutEffect, useRef } from "react";
import { BODIES, bodyImage, ownerLabel, type Body } from "@/lib/bodies";
import { events, fmtTime, getEvent, getSession, recordings, sessions, type Recording, type SblEvent, type Session } from "@/lib/data";
import { allTopics, library, topicId, type Paper, type Scope } from "@/lib/library";
import { useFollowing } from "@/components/following";
import { progressOf, realRecordings, usePlayer } from "@/components/player";
import { EventMark, StatusPill } from "@/components/ui";
import { ExternalIcon, LockIcon, PauseIcon, PlayIcon, TranscriptIcon } from "@/components/icons";

/** Recordings of published events, newest first. Re-render with usePlayer(). */
export function recordingsIn(scope: Scope = {}): Recording[] {
  const ids = new Set(library(events, sessions, scope).sessions.map(s => s.id));
  return [...realRecordings(), ...recordings].filter(r => ids.has(r.sessionId) && getEvent(r.eventSlug));
}

export function RecordingRow({ r }: { r: Recording }) {
  const { load, track, playing, toggle, position } = usePlayer();
  const ev = getEvent(r.eventSlug)!;
  const active = track?.id === r.id;
  const pct = r.durationSec ? Math.min(1, (active ? position : progressOf(r)) / r.durationSec) : 0;
  return <li className="rec-row">
    <Link href={`/listen/${r.id}`} className="rec-main">
      <EventMark event={ev} size={52} />
      <span className="row-body">
        <strong>{r.title}</strong>
        {r.title !== ev.title && <span className="row-text">{ev.title}</span>}
        <span className="rec-meta">
          <span>{ownerLabel(ev)}</span><span>{r.dateLabel}</span><span>{fmtTime(r.durationSec)}</span>
          {r.hasTranscript && <span className="meta-icon"><TranscriptIcon size={13} />Transcript</span>}
          {r.attendeesOnly && <span className="meta-icon"><LockIcon size={12} />Attendees</span>}
        </span>
        {pct > 0 && <span className="bar"><i style={{ width: `${pct * 100}%` }} /></span>}
      </span>
    </Link>
    <button className="progress-play" style={{ "--p": pct } as React.CSSProperties} onClick={() => active ? toggle() : load(r.id)} aria-label={active && playing ? "Pause" : `Play ${r.title}`}>
      {active && playing ? <PauseIcon size={16} /> : <PlayIcon size={16} />}
    </button>
  </li>;
}

export function EventCard({ event: e }: { event: SblEvent }) {
  return <Link href={`/events/${e.slug}`} className="event-card">
    <div className="event-card-top"><EventMark event={e} size={44} /><StatusPill status={e.status} /></div>
    <strong>{e.title}</strong>
    <small>{[ownerLabel(e), e.dateLabel, e.venue].filter(Boolean).join(" · ")}</small>
  </Link>;
}

/** A deck: its first slide and what it's from. */
export function DeckCard({ session: s }: { session: Session }) {
  const ev = getEvent(s.eventSlug)!, first = s.slides[0]!;
  return <Link href={`/slides/${s.id}`} className="deck-card">
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <span className="deck-cover">{first.image ? <img src={first.image} alt="" loading="lazy" decoding="async" /> : <b>{first.title}</b>}</span>
    <strong>{s.title}</strong>
    <small>{ownerLabel(ev)} · {ev.shortTitle} · {s.slides.length} {s.slides.length === 1 ? "slide" : "slides"}</small>
  </Link>;
}

export function PaperRow({ p }: { p: Paper }) {
  return <li><a className="row" href={p.url} target="_blank" rel="noopener noreferrer">
    <span className="row-body"><strong>{p.title}</strong><span className="row-text">{ownerLabel(p.event)} · {p.event.shortTitle}</span></span>
    <ExternalIcon size={16} />
  </a></li>;
}

const plural = (n: number, one: string) => `${n} ${n === 1 ? one : one + "s"}`;
/** What a body has, for its tile. */
export function bodyCounts(id: string) {
  const l = library(events, sessions, { body: id }), recs = recordingsIn({ body: id }).length;
  return { total: l.events.length, label: l.events.length ? [plural(l.events.length, "event"), recs ? plural(recs, "recording") : ""].filter(Boolean).join(" · ") : "Nothing yet" };
}
/** Every body: followed ones first, then those with events. */
export function bodiesToBrowse(followed: string[] = []) {
  const rank = new Map(BODIES.map(b => [b.id, followed.includes(b.id) ? 0 : bodyCounts(b.id).total ? 1 : 2]));
  return [...BODIES].sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
}

/** A body's profile image, or its short name. */
export const BodyMark = ({ body, size = 44 }: { body: Body; size?: number }) => bodyImage(body)
  ? <span className="mark logo" style={{ width: size, height: size, padding: size * 0.08, backgroundImage: `url(${bodyImage(body)})` }} />
  : <span className="mark" style={{ width: size, height: size, fontSize: size * Math.min(0.32, 1.2 / body.short.length) }}>{body.short}</span>;

export function BodyTiles() {
  const followed = useFollowing() ?? [], row = useRef<HTMLDivElement>(null), order = followed.join();
  // Followed bodies arrive after the page and move to the front; the browser would keep the old first tile in view.
  useLayoutEffect(() => { if (row.current) row.current.scrollLeft = 0; }, [order]);
  return <div className="hscroll cards" ref={row}>{bodiesToBrowse(followed).map(b => <Link key={b.id} href={`/bodies/${b.id}`} className="body-tile"><BodyMark body={b} /><strong>{b.name}</strong><small>{followed.includes(b.id) && "Following · "}{bodyCounts(b.id).label}</small></Link>)}</div>;
}
export const TopicChips = () => <div className="topic-chips">{allTopics(events, sessions).map(a => <Link key={a} href={`/topics/${topicId(a)}`} className="chip">{a}</Link>)}</div>;

/** Everything in one body or topic: recordings, slides, papers and events. */
export function LibrarySections({ scope }: { scope: Scope }) {
  usePlayer(); // re-render when recordings arrive
  const l = library(events, sessions, scope), recs = recordingsIn(scope);
  if (!l.events.length) return <p className="empty">No events or recordings yet.</p>;
  return <>
    {recs.length > 0 && <section className="section"><div className="section-head"><h2>Recordings</h2></div><ul className="list">{recs.map(r => <RecordingRow key={r.id} r={r} />)}</ul></section>}
    {l.decks.length > 0 && <section className="section"><div className="section-head"><h2>Slides</h2></div><div className="hscroll cards">{l.decks.map(s => <DeckCard key={s.id} session={s} />)}</div></section>}
    {l.papers.length > 0 && <section className="section"><div className="section-head"><h2>Papers and documents</h2></div><ul className="list">{l.papers.map(p => <PaperRow key={p.event.slug + p.url + p.title} p={p} />)}</ul></section>}
    {scope.topic && <section className="section"><div className="section-head"><h2>Sessions</h2></div><ul className="list">{l.sessions.map(s => { const ev = getEvent(s.eventSlug)!; return <li key={s.id}><Link href={`/events/${ev.slug}`} className="row"><EventMark event={ev} size={44} /><span className="row-body"><strong>{s.title}</strong><span className="row-text">{ownerLabel(ev)} · {ev.shortTitle}</span></span></Link></li>; })}</ul></section>}
    <section className="section"><div className="section-head"><h2>Events</h2></div><div className="hscroll cards">{l.events.map(e => <EventCard key={e.slug} event={e} />)}</div></section>
  </>;
}
