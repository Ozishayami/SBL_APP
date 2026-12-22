"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { events, isSampleProgramme, recordings, sessions, speakers, getEvent, fmtTime } from "@/lib/data";
import { realRecordings, usePlayer } from "@/components/player";
import { useProgramme } from "@/components/programme";
import { Avatar, EventMark, SampleNote, SectionHeader } from "@/components/ui";
import { BODIES, bodyOf, ownerLabel } from "@/lib/bodies";
import { topicId, topicsIn } from "@/lib/library";
import { bodiesWithContent, BodyMark, bodyCounts, EventCard } from "@/components/library";
import { SaidResults, useSaid } from "@/components/transcript-search";
import { SearchIcon } from "@/components/icons";

export default function ExplorePage() {
  useProgramme(); // re-render when the programme changes
  usePlayer(); // and when recordings arrive
  const allRecordings = [...realRecordings(), ...recordings].filter(r => getEvent(r.eventSlug));
  const [q, setQ] = useState("");
  // The search stays in the address, so Back from a result returns to it.
  useEffect(() => { setQ(new URLSearchParams(window.location.search).get("q") ?? ""); }, []);
  const search = (v: string) => { setQ(v); window.history.replaceState(null, "", v.trim() ? `/explore?q=${encodeURIComponent(v.trim())}` : "/explore"); };
  const term = q.trim().toLowerCase();
  const conferences = events.filter(e => e.kind === "conference");
  const webinars = events.filter(e => e.kind === "webinar");

  const topics = topicsIn(events, sessions);

  return <main className="page">
    <header className="page-top"><h1>Explore</h1></header>
    <label className="search">
      <SearchIcon size={18} />
      <input value={q} onChange={e => search(e.target.value)} placeholder="Search titles, speakers and what was said" aria-label="Search" maxLength={100} enterKeyHint="search" />
    </label>

    {term ? <SearchResults term={term} /> : <>
      <div className="tiles">
        <Link href="#conferences" className="tile"><b>{conferences.length}</b><span>Conferences</span></Link>
        <Link href="#webinars" className="tile"><b>{webinars.length}</b><span>Webinars</span></Link>
        <Link href="/recordings" className="tile"><b>{allRecordings.length}</b><span>Recordings</span></Link>
        <Link href="#speakers" className="tile"><b>{speakers.length}</b><span>Speakers</span></Link>
      </div>

      <section className="section">
        <SectionHeader title="NBA bodies" href="/bodies" />
        <div className="hscroll cards">{bodiesWithContent().map(b => <Link key={b.id} href={`/bodies/${b.id}`} className="body-tile"><BodyMark body={b} /><strong>{b.name}</strong><small>{bodyCounts(b.id).label}</small></Link>)}</div>
      </section>

      {topics.length > 0 && <section className="section">
        <SectionHeader title="Topics" />
        <div className="topic-chips">{topics.map(t => <Link key={t.area} href={`/topics/${topicId(t.area)}`} className="chip">{t.area}</Link>)}</div>
      </section>}

      {conferences.length > 0 && <section className="section" id="conferences">
        <SectionHeader title="Conferences" />
        <div className="hscroll cards">{conferences.map(e => <EventCard key={e.slug} event={e} />)}</div>
      </section>}

      {webinars.length > 0 && <section className="section" id="webinars">
        <SectionHeader title="Webinars" sub="Hosted on Zoom and Google Meet" />
        <div className="hscroll cards">{webinars.map(e => <EventCard key={e.slug} event={e} />)}</div>
      </section>}

      {allRecordings.length > 0 && <section className="section">
        <SectionHeader title="Recordings" href="/recordings" />
        <ul className="list">{allRecordings.slice(0, 3).map(r => {
          const ev = getEvent(r.eventSlug)!;
          return <li key={r.id}><Link href={`/listen/${r.id}`} className="row">
            <EventMark event={ev} size={44} />
            <span className="row-body"><strong>{r.title}</strong><span className="row-text">{ev.shortTitle} · {fmtTime(r.durationSec)}</span></span>
          </Link></li>;
        })}</ul>
      </section>}

      <section className="section" id="speakers">
        <SectionHeader title="Speakers" />
        <div className="hscroll speakers">{speakers.map(s => <Link key={s.id} href={`/speakers/${s.id}`} className="speaker-tile">
          <Avatar speaker={s} size={64} /><strong>{s.name}</strong><small>{s.role}</small>
        </Link>)}</div>
      </section>
      {isSampleProgramme && <SampleNote />}
    </>}
  </main>;
}

function SearchResults({ term }: { term: string }) {
  const ev = events.filter(e => `${e.title} ${ownerLabel(e)} ${bodyOf(e).name}`.toLowerCase().includes(term));
  const bo = BODIES.filter(b => `${b.short} ${b.name}`.toLowerCase().includes(term));
  const se = sessions.filter(s => `${s.title} ${s.topic} ${(s.areas ?? []).join(" ")}`.toLowerCase().includes(term));
  const sp = speakers.filter(s => `${s.name} ${s.role}`.toLowerCase().includes(term));
  const said = useSaid(term);
  const titles = bo.length + ev.length + se.length + sp.length;
  return <>
    {titles > 0 && <ul className="list">
    {bo.map(b => <li key={b.id}><Link href={`/bodies/${b.id}`} className="row"><BodyMark body={b} size={40} /><span className="row-body"><strong>{b.name}</strong><span className="row-text">NBA body · {bodyCounts(b.id).label}</span></span></Link></li>)}
    {ev.map(e => <li key={e.slug}><Link href={`/events/${e.slug}`} className="row"><EventMark event={e} size={40} /><span className="row-body"><strong>{e.title}</strong><span className="row-text">Event · {e.dateLabel}</span></span></Link></li>)}
    {se.map(s => { const e = getEvent(s.eventSlug)!; return <li key={s.id}><Link href={`/events/${e.slug}`} className="row"><EventMark event={e} size={40} /><span className="row-body"><strong>{s.title}</strong><span className="row-text">Session · {e.shortTitle} · {s.start}</span></span></Link></li>; })}
    {sp.map(s => <li key={s.id}><Link href={`/speakers/${s.id}`} className="row"><Avatar speaker={s} size={40} /><span className="row-body"><strong>{s.name}</strong><span className="row-text">Speaker · {s.role}</span></span></Link></li>)}
    </ul>}
    {said.hits.length > 0 && <section className="section"><SectionHeader title="Said in recordings" /><SaidResults hits={said.hits} /></section>}
    <p className="empty" role="status">{said.state === "loading" ? (said.hits.length ? "" : "Searching recordings…")
      : said.state === "failed" ? "Couldn’t search inside recordings. Check your connection and try again."
      : !titles && !said.hits.length ? (term.length < 3 ? "Keep typing to search inside recordings." : `No results for “${term}”.`) : ""}</p>
  </>;
}
