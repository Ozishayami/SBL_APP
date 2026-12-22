"use client";

import Link from "next/link";
import { BODIES } from "@/lib/bodies";
import { BodyMark, bodyCounts } from "@/components/library";
import { usePlayer } from "@/components/player";
import { useProgramme } from "@/components/programme";

/** Organiser: the NBA bodies and their profiles. */
export default function BodiesAdmin() {
  useProgramme(); usePlayer(); // re-render when the programme or recordings change
  return <main className="page organiser">
    <div className="ops-head">
      <div><h1>Bodies</h1><p>The NBA sections, forums and branches members browse by. Each has a profile with its image, a short about and its current directors.</p></div>
      <div className="ops-actions"><Link className="btn primary" href="/organiser/bodies/new">New body</Link></div>
    </div>
    <section className="section">
      <ul className="list">{BODIES.map(b => <li key={b.id}><Link href={`/organiser/bodies/${b.id}`} className="row">
        <BodyMark body={b} size={44} />
        <span className="row-body"><strong>{b.name}</strong><span className="row-text">{bodyCounts(b.id).label} · {b.directors ? `${b.directors.length} ${b.directors.length === 1 ? "director" : "directors"}` : "No directors added"}</span></span>
      </Link></li>)}</ul>
    </section>
  </main>;
}
