import Link from "next/link";
import { events, sessionsFor } from "@/lib/data";
import { loadProgramme } from "@/lib/programme-store";
import { quizzes } from "@/lib/interact/sample-quizzes";
import { ChevronRight } from "@/components/icons";
import { OrganiserAccount } from "./account";

export const metadata = { title: "Organiser · NBA-SBL" };

/** Organiser dashboard. Only signed-in organisers reach /organiser (see middleware). */
export default async function OrganiserHome() {
  await loadProgramme();
  return <main className="page organiser">
    <header className="page-top"><h1>Organiser</h1></header>
    <p className="lede">Manage members, moderate Q&amp;A, name transcript speakers and host live quizzes. Changes reach attendees within seconds.</p>
    <OrganiserAccount />
    <section className="section">
      <ul className="list"><li>
        <Link className="row" href="/organiser/programme">
          <span className="row-body"><strong>Programme</strong><span className="row-text">Events, sessions, speakers and their slides</span></span>
          <ChevronRight size={18} className="muted" />
        </Link>
      </li><li>
        <Link className="row" href="/organiser/members">
          <span className="row-body"><strong>Members</strong><span className="row-text">Add members, reset passwords, make organisers</span></span>
          <ChevronRight size={18} className="muted" />
        </Link>
      </li><li>
        <Link className="row" href="/organiser/live">
          <span className="row-body"><strong>Live audio</strong><span className="row-text">Stream set-up, on-air session, recordings and transcripts</span></span>
          <ChevronRight size={18} className="muted" />
        </Link>
      </li></ul>
    </section>
    <section className="section">
      <div className="section-head"><h2>Live quizzes</h2><p>Open the host screen on the projector. Sample quiz until quiz authoring is built.</p></div>
      <ul className="list">{quizzes.map(q => <li key={q.id}>
        <Link className="row" href={`/organiser/quiz/${q.id}`}>
          <span className="row-body"><strong>{q.title}</strong><span className="row-text">{q.questions.length} questions · players join at /play/{q.id}</span></span>
          <ChevronRight size={18} className="muted" />
        </Link>
      </li>)}</ul>
    </section>
    {events.map(e => {
      const list = sessionsFor(e.slug).filter(s => s.track !== "Break");
      if (!list.length) return null;
      return <section key={e.slug} className="section">
        <div className="section-head"><h2>{e.shortTitle}</h2></div>
        <ul className="list">{list.map(s => <li key={s.id}>
          <div className="row org-row">
            <span className="row-body"><strong>{s.title}</strong><span className="row-text">{s.start} · {s.status === "live" ? "Live now" : s.status === "ended" ? "Ended" : "Upcoming"}</span></span>
            <span className="org-links">
              <Link className="chip" href={`/organiser/sessions/${s.id}/qa`}>Q&amp;A</Link>
              <Link className="chip" href={`/organiser/sessions/${s.id}/speakers`}>Speakers</Link>
              <Link className="chip" href={`/organiser/sessions/${s.id}/display`}>Screen</Link>
              <Link className="chip" href={`/present/${s.id}`}>Slides</Link>
            </span>
          </div>
        </li>)}</ul>
      </section>;
    })}
  </main>;
}
