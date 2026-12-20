"use client";

import Link from "next/link";
import { useState } from "react";
import { getEvent, sessions, speakersFor } from "@/lib/data";
import { EventMark, SampleNote, StatusPill } from "@/components/ui";
import { BellIcon } from "@/components/icons";

const DAYS = [
  { key: "2026-12-20", d: 20, w: "Sun", m: "Dec" },
  { key: "2026-12-21", d: 21, w: "Mon", m: "Dec" },
  { key: "2026-12-22", d: 22, w: "Tue", m: "Dec" },
  { key: "2027-01-08", d: 8, w: "Thu", m: "Jan" },
  { key: "2027-01-14", d: 14, w: "Wed", m: "Jan" },
];

// Maps sample sessions onto calendar dates.
const dateOf = (s: (typeof sessions)[number]) => {
  if (s.eventSlug === "annual-conference") return DAYS[s.day - 1].key;
  if (s.eventSlug === "fintech-webinar") return DAYS[0].key;
  if (s.eventSlug === "capital-markets-clinic") return DAYS[3].key;
  return DAYS[4].key;
};

export default function CalendarPage() {
  const [sel, setSel] = useState(DAYS[0].key);
  const [reminded, setReminded] = useState<Set<string>>(new Set(["disputes"]));
  const list = sessions.filter(s => dateOf(s) === sel).sort((a, b) => a.start.localeCompare(b.start));

  return <main className="page">
    <header className="page-top"><h1>Calendar</h1></header>
    <div className="hscroll week">
      {DAYS.map((d, i) => {
        const count = sessions.filter(s => dateOf(s) === d.key).length;
        return <button key={d.key} className={sel === d.key ? "week-day on" : "week-day"} onClick={() => setSel(d.key)}>
          <small>{i === 0 ? "Today" : d.w}</small><b>{d.d}</b><span className="dots">{Array.from({ length: Math.min(count, 3) }).map((_, j) => <i key={j} />)}</span>
        </button>;
      })}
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
            <small>{speakersFor(s).map(x => x.name).join(", ") || s.room} · {s.delivery === "external" ? (s.platform === "zoom" ? "Zoom" : "Google Meet") : s.room}</small>
          </Link>
          {s.status === "upcoming" && <button className={on ? "round-btn sm on" : "round-btn sm"} aria-pressed={on} aria-label="Remind me" onClick={() => setReminded(r => { const n = new Set(r); if (on) n.delete(s.id); else n.add(s.id); return n; })}><BellIcon size={16} /></button>}
        </li>;
      })}
      {!list.length && <li className="empty">No sessions on this day.</li>}
    </ul>
    <SampleNote />
  </main>;
}
