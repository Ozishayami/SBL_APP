import Link from "next/link";
import { events, sessionsFor } from "@/lib/data";
import { ChevronRight } from "@/components/icons";

export const metadata = { title: "Organiser · NBA-SBL" };

/** Organiser home. Access to changes is checked per action with the organiser token. */
export default function OrganiserHome() {
  return <main className="page organiser">
    <header className="page-top"><h1>Organiser</h1></header>
    <p className="lede">Name the speakers the transcript detects, and correct mistakes. Changes appear for attendees within seconds.</p>
    {events.map(e => {
      const list = sessionsFor(e.slug).filter(s => s.track !== "Break");
      if (!list.length) return null;
      return <section key={e.slug} className="section">
        <div className="section-head"><h2>{e.shortTitle}</h2></div>
        <ul className="list">{list.map(s => <li key={s.id}>
          <Link className="row" href={`/organiser/sessions/${s.id}/speakers`}>
            <span className="row-body"><strong>{s.title}</strong><span className="row-text">{s.start} · {s.status === "live" ? "Live now" : s.status === "ended" ? "Ended" : "Upcoming"}</span></span>
            <ChevronRight size={18} className="muted" />
          </Link>
        </li>)}</ul>
      </section>;
    })}
  </main>;
}
