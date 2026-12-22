"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { calendarDays, openingDay } from "@/lib/calendar";
import { events, getEvent, isSampleProgramme, platformName, sessions, speakersFor } from "@/lib/data";
import { useProgramme } from "@/components/programme";
import { EventMark, SampleNote, StatusPill } from "@/components/ui";
import { BellIcon } from "@/components/icons";

const localToday = () => { const n = new Date(); return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`; };

export default function CalendarPage() {
  const { v } = useProgramme(); // re-render when the programme changes
  const days = useMemo(() => calendarDays(events, sessions, isSampleProgramme), [v]); // eslint-disable-line react-hooks/exhaustive-deps
  const [picked, setPicked] = useState<string | null>(null);
  const [today, setToday] = useState(""); // the phone's date: known once the page runs there
  useEffect(() => { setToday(localToday()); }, []);
  const [reminded, setReminded] = useState<Set<string>>(new Set(["disputes"]));
  const sel = days.some(d => d.key === picked) ? picked : openingDay(days, today);
  const list = days.find(d => d.key === sel)?.sessions ?? [];

  return <main className="page">
    <header className="page-top"><h1>Calendar</h1></header>
    <div className="hscroll week">
      {days.map(d => <button key={d.key} className={sel === d.key ? "week-day on" : "week-day"} aria-pressed={sel === d.key} aria-label={`${d.w} ${d.d} ${d.m}`} onClick={() => setPicked(d.key)}>
        <small>{d.key === today ? "Today" : d.w}</small><b>{d.d}</b><small>{d.m}</small><span className="dots">{Array.from({ length: Math.min(d.sessions.length, 3) }).map((_, j) => <i key={j} />)}</span>
      </button>)}
    </div>

    <ul className="list cal-list">
      {list.map(s => {
        const ev = getEvent(s.eventSlug)!;
        const on = reminded.has(s.id);
        return <li key={s.id} className="cal-row">
          <div className="agenda-time"><b>{s.start}</b><small>{s.end}</small></div>
          <Link href={`/events/${ev.slug}`} className="cal-card">
            <div className="agenda-head"><span className="cal-ev"><EventMark event={ev} size={22} /><span>{ev.shortTitle}</span></span><StatusPill status={s.status} /></div>
            <strong>{s.title}</strong>
            <small>{speakersFor(s).map(x => x.name).join(", ") || s.room} · {s.delivery === "external" ? platformName(s) : s.room}</small>
          </Link>
          {/* Reminders are a design preview: nothing is sent yet, so real sessions don't offer them. */}
          {isSampleProgramme && s.status === "upcoming" && <button className={on ? "round-btn sm on" : "round-btn sm"} aria-pressed={on} aria-label="Remind me" onClick={() => setReminded(r => { const n = new Set(r); if (on) n.delete(s.id); else n.add(s.id); return n; })}><BellIcon size={16} /></button>}
        </li>;
      })}
      {!list.length && <li className="empty">{days.length ? "No sessions on this day." : "No dated events yet."}</li>}
    </ul>
    {isSampleProgramme && <SampleNote />}
  </main>;
}
