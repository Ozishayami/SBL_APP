"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { events, fmtTime, getEvent, getSession, isSampleProgramme, recordings, speakersFor } from "@/lib/data";
import { useProgramme } from "@/components/programme";
import { progressOf, realRecordings, usePlayer } from "@/components/player";
import { EventMark, SampleNote } from "@/components/ui";
import { ChevronLeft, LockIcon, PauseIcon, PlayIcon, TranscriptIcon } from "@/components/icons";

export default function RecordingsPage() {
  const { v } = useProgramme(); // re-render when the programme changes
  const { load, track, playing, toggle, catalogueVersion } = usePlayer();
  const [filter, setFilter] = useState("all");
  // Real recordings of the conference stream first; sample recordings after, for the design preview.
  const all = useMemo(() => [...realRecordings(), ...recordings].filter(r => getEvent(r.eventSlug) && getSession(r.sessionId)), [catalogueVersion, v]); // eslint-disable-line react-hooks/exhaustive-deps
  const list = all.filter(r => filter === "all" || r.eventSlug === filter);
  const featured = all[0];

  return <main className="page">
    <header className="page-top">
      <Link href="/explore" className="round-btn" aria-label="Back"><ChevronLeft /></Link>
    </header>
    <h1 className="title-lg">Recordings</h1>
    <p className="lede">Replays of past sessions, with transcripts and subtitles.</p>

    {featured && <Link href={`/listen/${featured.id}`} className="feature">
      <span className="kicker">Recently added</span>
      <h2>{featured.title}</h2>
      <p>{getEvent(featured.eventSlug)?.title}</p>
      <span className="feature-foot"><span className="btn primary small"><PlayIcon size={14} />Play</span><small>{fmtTime(featured.durationSec)}</small></span>
    </Link>}
    {!featured && <p className="empty">No recordings yet. Sessions appear here after they are broadcast or uploaded.</p>}

    {featured && <div className="chips">
      <button className={filter === "all" ? "chip on" : "chip"} onClick={() => setFilter("all")}>All</button>
      {events.filter(e => all.some(r => r.eventSlug === e.slug)).map(e => <button key={e.slug} className={filter === e.slug ? "chip on" : "chip"} onClick={() => setFilter(e.slug)}>{e.shortTitle}</button>)}
    </div>}

    <ul className="list">
      {list.map(r => {
        const ev = getEvent(r.eventSlug)!;
        const s = getSession(r.sessionId)!;
        const active = track?.id === r.id;
        const pct = r.durationSec ? progressOf(r) / r.durationSec : 0;
        return <li key={r.id} className="rec-row">
          <Link href={`/listen/${r.id}`} className="rec-main">
            <EventMark event={ev} size={52} />
            <span className="row-body">
              <strong>{r.title}</strong>
              <span className="row-text">{speakersFor(s).map(x => x.name).join(", ") || ev.shortTitle}</span>
              <span className="rec-meta">
                <span>{r.dateLabel}</span><span>{fmtTime(r.durationSec)}</span>
                {r.hasTranscript && <span className="meta-icon"><TranscriptIcon size={13} />Transcript</span>}
                {r.attendeesOnly && <span className="meta-icon"><LockIcon size={12} />Attendees</span>}
              </span>
              {pct > 0 && <span className="bar"><i style={{ width: `${pct * 100}%` }} /></span>}
            </span>
          </Link>
          <button className="progress-play" style={{ "--p": active ? 1 : pct } as React.CSSProperties} onClick={() => active ? toggle() : load(r.id)} aria-label={active && playing ? "Pause" : `Play ${r.title}`}>
            {active && playing ? <PauseIcon size={16} /> : <PlayIcon size={16} />}
          </button>
        </li>;
      })}
    </ul>
    {isSampleProgramme && <SampleNote>Sample recordings. Real recordings appear here after each broadcast.</SampleNote>}
  </main>;
}
