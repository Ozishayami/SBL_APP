import Link from "next/link";
import { notFound } from "next/navigation";
import { getEvent, getSpeaker, isSampleProgramme, sessions } from "@/lib/data";
import { loadProgramme } from "@/lib/programme-store";
import { Avatar, EventMark, SampleNote, SectionHeader, StatusPill } from "@/components/ui";
import { ChevronLeft, LinkedInIcon } from "@/components/icons";

export default async function SpeakerPage({ params }: { params: Promise<{ id: string }> }) {
  await loadProgramme();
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
      {sp.linkedin && <div className="hero-actions"><a className="btn" href={sp.linkedin} target="_blank" rel="noopener noreferrer"><LinkedInIcon size={16} />LinkedIn</a></div>}
    </section>
    {sp.bio && <section className="section"><SectionHeader title="Biography" /><p className="body-text">{sp.bio}</p></section>}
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
    {isSampleProgramme && <SampleNote />}
  </main>;
}
