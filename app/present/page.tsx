"use client";

import Link from "next/link";
import { getEvent, sessions } from "@/lib/data";
import { useMe } from "@/components/auth";
import { useProgramme } from "@/components/programme";
import { ChevronLeft, ChevronRight } from "@/components/icons";

/** Sessions the signed-in member speaks at (organisers see every session). */
export default function MySessions() {
  useProgramme();
  const me = useMe();
  const list = me ? sessions.filter(s => s.track !== "Break" && (me.role === "organiser" || s.speakerIds.includes(me.id))) : [];
  return <main className="page">
    <header className="page-top compact"><Link href="/profile" className="round-btn" aria-label="Back"><ChevronLeft /></Link></header>
    <h1 className="title-lg">{me?.role === "organiser" ? "Session slides" : "My sessions"}</h1>
    <p className="lede">Upload your slides and present them from your phone. Organisers make them live when the session starts.</p>
    {me === undefined ? <p className="empty">Loading…</p> : !list.length ? <p className="empty">You aren&apos;t listed as a speaker on any session yet. Organisers add speakers in the programme.</p> :
      <ul className="list">{list.map(s => {
        const ev = getEvent(s.eventSlug);
        return <li key={s.id}><Link className="row" href={`/present/${s.id}`}>
          <span className="row-body"><strong>{s.title}</strong><span className="row-text">{[ev?.shortTitle, `${ev?.days.find(d => d.day === s.day)?.label ?? ""} ${s.start}`.trim(), s.slides.some(x => x.image) ? "Slides live" : null].filter(Boolean).join(" · ")}</span></span>
          <ChevronRight size={18} className="muted" />
        </Link></li>;
      })}</ul>}
  </main>;
}
