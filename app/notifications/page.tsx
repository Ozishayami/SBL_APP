import Link from "next/link";
import { activities, getEvent } from "@/lib/data";
import { loadProgramme } from "@/lib/programme-store";
import { EventMark, SampleNote } from "@/components/ui";
import { ChevronLeft } from "@/components/icons";

export default async function NotificationsPage() {
  await loadProgramme();
  return <main className="page">
    <header className="page-top"><Link href="/" className="round-btn" aria-label="Back"><ChevronLeft /></Link></header>
    <h1 className="title-lg">Notifications</h1>
    <ul className="list">
      {activities.map(a => {
        const ev = getEvent(a.eventSlug)!;
        return <li key={a.id}><Link href={`/events/${ev.slug}`} className="row">
          <EventMark event={ev} size={44} />
          <span className="row-body">
            <span className="row-title"><strong>{a.label}</strong><small>{a.ago}{a.unread && <i className="unread" />}</small></span>
            <span className="row-text">{a.title}</span>
          </span>
        </Link></li>;
      })}
    </ul>
    <SampleNote />
  </main>;
}
