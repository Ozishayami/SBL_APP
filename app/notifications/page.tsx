import Link from "next/link";
import { activities, getEvent, isSampleProgramme } from "@/lib/data";
import { loadProgramme } from "@/lib/programme-store";
import { EventMark, SampleNote } from "@/components/ui";
import { ChevronLeft } from "@/components/icons";

export const dynamic = "force-dynamic";

export default async function NotificationsPage() {
  await loadProgramme();
  // Server-side bindings include drafts; members only see published events' updates.
  const list = activities.filter(a => getEvent(a.eventSlug)?.published !== false);
  return <main className="page">
    <header className="page-top"><Link href="/" className="round-btn" aria-label="Back"><ChevronLeft /></Link></header>
    <h1 className="title-lg">Notifications</h1>
    <ul className="list">
      {list.map(a => {
        const ev = getEvent(a.eventSlug)!;
        return <li key={a.id}><Link href={`/events/${ev.slug}`} className="row">
          <EventMark event={ev} size={44} />
          <span className="row-body">
            <span className="row-title"><strong>{a.label}</strong><small>{a.ago}{a.unread && <i className="unread" />}</small></span>
            <span className="row-text">{a.title}{a.body ? ` — ${a.body}` : ""}</span>
          </span>
        </Link></li>;
      })}
    </ul>
    {!list.length && <p className="empty">No updates yet. Organisers' announcements appear here.</p>}
    {isSampleProgramme && <SampleNote />}
  </main>;
}
