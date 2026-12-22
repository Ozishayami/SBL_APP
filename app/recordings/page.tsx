"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { BODIES, bodyOf } from "@/lib/bodies";
import { fmtTime, getEvent, getSession, isSampleProgramme, recordings } from "@/lib/data";
import { RecordingRow } from "@/components/library";
import { useProgramme } from "@/components/programme";
import { realRecordings, usePlayer } from "@/components/player";
import { SampleNote } from "@/components/ui";
import { ChevronLeft, PlayIcon } from "@/components/icons";

export default function RecordingsPage() {
  const { v } = useProgramme(); // re-render when the programme changes
  const { catalogueVersion } = usePlayer();
  const [filter, setFilter] = useState("all");
  // Real recordings of the conference stream first; sample recordings after, for the design preview.
  const all = useMemo(() => [...realRecordings(), ...recordings].filter(r => getEvent(r.eventSlug) && getSession(r.sessionId)), [catalogueVersion, v]); // eslint-disable-line react-hooks/exhaustive-deps
  const list = all.filter(r => filter === "all" || bodyOf(getEvent(r.eventSlug)!).id === filter);
  const bodies = BODIES.filter(b => all.some(r => bodyOf(getEvent(r.eventSlug)!).id === b.id));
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

    {bodies.length > 1 && <div className="chips">
      <button className={filter === "all" ? "chip on" : "chip"} aria-pressed={filter === "all"} onClick={() => setFilter("all")}>All</button>
      {bodies.map(b => <button key={b.id} className={filter === b.id ? "chip on" : "chip"} aria-pressed={filter === b.id} onClick={() => setFilter(b.id)}>{b.short}</button>)}
    </div>}

    <ul className="list">{list.map(r => <RecordingRow key={r.id} r={r} />)}</ul>
    {isSampleProgramme && <SampleNote>Sample recordings. Real recordings appear here after each broadcast.</SampleNote>}
  </main>;
}
