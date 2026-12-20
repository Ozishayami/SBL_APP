import Link from "next/link";
import { notFound } from "next/navigation";
import { getEvent, sessions, speakers, getSpeaker } from "@/lib/data";
import { Avatar, EventMark, SampleNote, SectionHeader, StatusPill } from "@/components/ui";
import { ChevronLeft, LinkedInIcon } from "@/components/icons";

export function generateStaticParams() {
  return speakers.map(s => ({ id: s.id }));
}

export default async function SpeakerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sp = getSpeaker(id);
  if (!sp) notFound();
  const theirs = sessions.filter(s => s.speakerIds.includes(id));
  return <main className="page">
    <header className="page-top"><Link href="/explore" className="round-btn" aria-label="Back"><ChevronLeft /></Link></header>
    <section className="profile-card">
      <Avatar speaker={sp} size={88} />
      <h2>{sp.name}</h2>
      <p>{sp.role}</p>
      <p className="muted small">{sp.organization}</p>
      <div className="hero-actions"><button className="btn"><LinkedInIcon size={16} />LinkedIn</button></div>
    </section>
    <section className="section"><SectionHeader title="Biography" /><p className="body-text">{sp.bio}</p></section>
    <section className="section">
      <SectionHeader title="Sessions" />
      <ul className="list">{theirs.map(s => {
        const ev = getEvent(s.eventSlug)!;
        return <li key={s.id}><Link href={`/events/${ev.slug}`} className="row">
          <EventMark event={ev} size={44} />
          <span className="row-body"><span className="row-title"><strong>{s.title}</strong><StatusPill status={s.status} /></span><span className="row-text">{ev.shortTitle} · {s.start}</span></span>
        </Link></li>;
      })}</ul>
    </section>
    <SampleNote />
  </main>;
}
