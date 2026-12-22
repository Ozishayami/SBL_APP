"use client";

import Link from "next/link";
import { useEffect } from "react";
import { ownerLabel } from "@/lib/bodies";
import { activities, agoLabel, getEvent, isSampleProgramme } from "@/lib/data";
import { api } from "@/components/interact";
import { useNotices } from "@/components/notices";
import { useProgramme } from "@/components/programme";
import { EventMark, SampleNote } from "@/components/ui";
import { ChevronLeft } from "@/components/icons";

/** Followed bodies' new events, recordings and transcripts, with the organisers' announcements. */
export default function NotificationsPage() {
  useProgramme(); // re-render when the programme changes
  const notices = useNotices();
  const newest = notices?.[0]?.unread ? notices[0].at : 0;
  useEffect(() => { if (newest) api("/api/me/notices", { method: "PUT", body: JSON.stringify({ at: newest }) }); }, [newest]);
  const list = [
    ...(notices ?? []).map(n => ({ id: n.id, slug: n.eventSlug, href: n.href, label: n.label, text: n.title, ago: agoLabel(n.at), at: n.at, unread: n.unread, followed: true })),
    ...activities.map(a => ({ id: a.id, slug: a.eventSlug, href: `/events/${a.eventSlug}`, label: a.label, text: a.title + (a.body ? ` — ${a.body}` : ""), ago: a.ago, at: a.at ?? 0, unread: a.unread, followed: false })),
  ].filter(x => { const e = getEvent(x.slug); return e && e.published !== false; }).sort((a, b) => b.at - a.at);
  return <main className="page">
    <header className="page-top"><Link href="/" className="round-btn" aria-label="Back"><ChevronLeft /></Link></header>
    <h1 className="title-lg">Notifications</h1>
    <ul className="list">
      {list.map(x => {
        const ev = getEvent(x.slug)!;
        return <li key={x.id}><Link href={x.href} className="row">
          <EventMark event={ev} size={44} />
          <span className="row-body">
            <span className="row-title"><strong>{x.label}</strong><small>{x.ago}{x.unread && <i className="unread" role="img" aria-label="New" />}</small></span>
            <span className="row-text">{x.followed && `${ownerLabel(ev)} · `}{x.text}</span>
          </span>
        </Link></li>;
      })}
    </ul>
    {!list.length && <p className="empty">{notices === null ? "Loading…" : "No notifications yet. Follow a body to hear about its new events, recordings and transcripts."}</p>}
    {!list.length && notices !== null && <p className="empty"><Link href="/bodies" className="btn">See NBA bodies</Link></p>}
    {isSampleProgramme && <SampleNote />}
  </main>;
}
