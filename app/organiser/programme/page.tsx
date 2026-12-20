"use client";

import Link from "next/link";
import { events, isSampleProgramme, sessionsFor } from "@/lib/data";
import { useProgramme } from "@/components/programme";
import { ChevronLeft, ChevronRight } from "@/components/icons";

/** Organiser: the real programme (events → sessions → speakers). */
export default function ProgrammeAdmin() {
  useProgramme();
  return <main className="page organiser">
    <header className="page-top compact"><Link href="/organiser" className="round-btn" aria-label="Back"><ChevronLeft /></Link></header>
    <h1 className="title-lg">Programme</h1>
    <p className="lede">Events, sessions and their speakers. Members see changes within a minute.</p>
    {isSampleProgramme && <p className="notice">Members currently see the <strong>sample programme</strong>. It disappears as soon as you create your first event.</p>}
    <Link className="btn primary block" href="/organiser/programme/new">New event</Link>
    {!isSampleProgramme && <section className="section">
      <div className="section-head"><h2>Events</h2></div>
      <ul className="list">{events.map(e => <li key={e.slug}>
        <Link className="row" href={`/organiser/programme/${e.slug}`}>
          <span className="row-body"><strong>{e.title}</strong><span className="row-text">{[e.dateLabel, `${sessionsFor(e.slug).length} sessions`, e.status === "live" ? "Live" : e.status === "ended" ? "Ended" : "Upcoming"].filter(Boolean).join(" · ")}</span></span>
          <ChevronRight size={18} className="muted" />
        </Link>
      </li>)}</ul>
    </section>}
  </main>;
}
