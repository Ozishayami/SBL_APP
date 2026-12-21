import Link from "next/link";
import { events, isSampleProgramme, sessions as allSessions, sessionsFor, speakersFor } from "@/lib/data";
import { loadProgramme } from "@/lib/programme-store";
import { EventMark } from "@/components/ui";
import { ChevronRight } from "@/components/icons";
import { OrganiserAccount } from "./account";

export const metadata = { title: "Organiser · NBA-SBL" };
export const dynamic = "force-dynamic";

/** Organiser dashboard: events first, then what's live, then the tools. Only organisers reach /organiser. */
export default async function OrganiserHome() {
  await loadProgramme(true);
  const live = isSampleProgramme ? [] : allSessions.filter(s => s.status === "live" && s.track !== "Break");
  const order = { live: 0, upcoming: 1, ended: 2 } as const;
  const list = [...events].sort((a, b) => order[a.status] - order[b.status]);
  return <main className="page organiser">
    <header className="page-top"><h1>Organiser</h1></header>
    <OrganiserAccount />

    <section className="section">
      <div className="section-head"><h2>Events</h2><Link className="chip" href="/organiser/programme/new">New event</Link></div>
      {isSampleProgramme ? <div className="notice">
        <p>Members currently see the <strong>sample programme</strong>. It disappears when you create your first event.</p>
        <Link className="btn primary block" href="/organiser/programme/new">Create your first event</Link>
      </div> : <ul className="org-events">{list.map(e => {
        const ss = sessionsFor(e.slug).filter(s => s.track !== "Break");
        const people = new Set(ss.flatMap(s => s.speakerIds));
        const draft = e.published === false;
        return <li key={e.slug}><Link href={`/organiser/programme/${e.slug}`} className="org-event">
          <EventMark event={e} size={48} />
          <span className="row-body">
            <strong>{e.title}</strong>
            <span className="row-text">{[e.dateLabel || "Dates not set", e.venue].filter(Boolean).join(" · ")}</span>
            <span className="org-event-meta">
              <span className={`state-tag ${draft ? "draft" : e.status}`}>{draft ? "Draft" : e.status === "live" ? "Happening now" : e.status === "ended" ? "Ended" : "Published"}</span>
              <small>{ss.length} {ss.length === 1 ? "session" : "sessions"} · {people.size} {people.size === 1 ? "speaker" : "speakers"}{e.announcements?.length ? ` · ${e.announcements.length} updates` : ""}</small>
            </span>
          </span>
          <ChevronRight size={18} className="muted" />
        </Link></li>;
      })}</ul>}
    </section>

    {live.length > 0 && <section className="section">
      <div className="section-head"><h2>Live now</h2></div>
      <ul className="list">{live.map(s => <li key={s.id}>
        <div className="row org-row">
          <span className="row-body"><strong>{s.title}</strong><span className="row-text">{[events.find(e => e.slug === s.eventSlug)?.shortTitle, `${s.start}–${s.end}`, s.room, speakersFor(s).map(p => p.name).join(", ")].filter(Boolean).join(" · ")}</span></span>
          <span className="org-links">
            <Link className="chip" href={`/organiser/sessions/${s.id}/qa`}>Q&amp;A</Link>
            <Link className="chip" href={`/organiser/sessions/${s.id}/display`}>Screen</Link>
            <Link className="chip" href={`/present/${s.id}`}>Slides</Link>
            {s.delivery === "native" && <Link className="chip" href={`/organiser/sessions/${s.id}/captions`}>Captions</Link>}
          </span>
        </div>
      </li>)}</ul>
    </section>}

    <section className="section">
      <div className="section-head"><h2>Tools</h2></div>
      <ul className="list">
        {[
          ["/organiser/members", "Members", "Accounts, profiles and contact details, organisers"],
          ["/organiser/quizzes", "Quizzes", "Write quizzes and host them on the venue screen"],
          ["/organiser/live", "Live audio", "Stream set-up, on-air session, recordings and transcripts"],
        ].map(([href, title, text]) => <li key={href}><Link className="row" href={href!}>
          <span className="row-body"><strong>{title}</strong><span className="row-text">{text}</span></span>
          <ChevronRight size={18} className="muted" />
        </Link></li>)}
      </ul>
    </section>
  </main>;
}
