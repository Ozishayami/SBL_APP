"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { getBody } from "@/lib/bodies";
import { BodyMark, LibrarySections } from "@/components/library";
import { useProgramme } from "@/components/programme";
import { Avatar } from "@/components/ui";
import { ChevronLeft } from "@/components/icons";

export default function BodyPage() {
  useProgramme(); // re-render when the programme changes
  const router = useRouter();
  const body = getBody(useParams<{ id: string }>().id);
  if (!body) return <main className="page"><p className="empty">No such body.</p><Link href="/bodies" className="btn">See all bodies</Link></main>;
  return <main className="page">
    <header className="page-top"><button className="round-btn" onClick={() => router.back()} aria-label="Back"><ChevronLeft /></button></header>
    <section className="event-hero">
      <BodyMark body={body} size={72} />
      <h1>{body.name}</h1>
      {body.about && <p className="body-about">{body.about}</p>}
    </section>
    {body.directors && <section className="section">
      <div className="section-head"><h2>Current directors</h2></div>
      <div className="hscroll speakers">{body.directors.map((d, i) => <div key={i} className="speaker-tile">
        <Avatar speaker={{ name: d.name, initials: d.name.split(/\s+/).slice(0, 2).map(w => w[0]!.toUpperCase()).join(""), hue: 226, photo: d.photo && `/api/slides/${d.photo}` }} size={64} />
        <strong>{d.name}</strong><small>{d.role}</small>
      </div>)}</div>
    </section>}
    <LibrarySections scope={{ body: body.id }} />
  </main>;
}
