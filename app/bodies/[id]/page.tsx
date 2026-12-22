"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { getBody } from "@/lib/bodies";
import { BodyMark, LibrarySections } from "@/components/library";
import { useProgramme } from "@/components/programme";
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
      <p>{body.about}</p>
    </section>
    <LibrarySections scope={{ body: body.id }} />
  </main>;
}
