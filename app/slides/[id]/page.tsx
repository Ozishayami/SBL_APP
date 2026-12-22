"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { getEvent, getSession, speakersFor } from "@/lib/data";
import { recordingsIn } from "@/components/library";
import { usePlayer } from "@/components/player";
import { useProgramme } from "@/components/programme";
import { ChevronLeft, PlayIcon } from "@/components/icons";

/** A session's slides, readable without a recording. */
export default function SlidesPage() {
  useProgramme(); usePlayer(); // re-render when the programme or recordings change
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const s = getSession(id), ev = s && getEvent(s.eventSlug);
  if (!s || !ev || !s.slides.length) return <main className="page"><p className="empty">These slides aren’t available.</p><Link href="/" className="btn">Go home</Link></main>;
  const rec = recordingsIn().find(r => r.sessionId === id);
  const people = speakersFor(s).map(x => x.name).join(", ");
  return <main className="page">
    <header className="page-top"><button className="round-btn" onClick={() => router.back()} aria-label="Back"><ChevronLeft /></button></header>
    <Link href={`/events/${ev.slug}`} className="kicker">{ev.shortTitle}</Link>
    <h1 className="title-lg">{s.title}</h1>
    {people && <p className="lede">{people}</p>}
    {rec && <Link href={`/listen/${rec.id}`} className="btn small slides-listen"><PlayIcon size={14} />Listen to the recording</Link>}
    <ol className="slide-pages">{s.slides.map((p, i) => <li key={p.id}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {p.image ? <img src={p.image} alt={`Slide ${i + 1}`} width={p.w} height={p.h} loading={i < 2 ? "eager" : "lazy"} decoding="async" />
        : <div className="slide-text"><h3>{p.title}</h3><p>{p.body}</p></div>}
      <small>{i + 1} / {s.slides.length}</small>
    </li>)}</ol>
  </main>;
}
