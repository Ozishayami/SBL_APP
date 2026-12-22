"use client";

import Link from "next/link";
import { BODIES } from "@/lib/bodies";
import { BodyMark, bodyCounts } from "@/components/library";
import { usePlayer } from "@/components/player";
import { useProgramme } from "@/components/programme";
import { ChevronLeft } from "@/components/icons";

export default function BodiesPage() {
  useProgramme(); usePlayer(); // re-render when the programme or recordings change
  return <main className="page">
    <header className="page-top"><Link href="/explore" className="round-btn" aria-label="Back"><ChevronLeft /></Link></header>
    <h1 className="title-lg">NBA bodies</h1>
    <p className="lede">Sections, forums and branches, each with its own events and recordings.</p>
    <ul className="list section">{BODIES.map(b => <li key={b.id}><Link href={`/bodies/${b.id}`} className="row">
      <BodyMark body={b} size={48} />
      <span className="row-body"><strong>{b.name}</strong><span className="row-text">{bodyCounts(b.id).label}</span></span>
    </Link></li>)}</ul>
  </main>;
}
