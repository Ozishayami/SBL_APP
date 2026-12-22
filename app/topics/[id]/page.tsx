"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { topicFrom } from "@/lib/library";
import { LibrarySections } from "@/components/library";
import { useProgramme } from "@/components/programme";
import { ChevronLeft } from "@/components/icons";

export default function TopicPage() {
  useProgramme(); // re-render when the programme changes
  const router = useRouter();
  const topic = topicFrom(useParams<{ id: string }>().id);
  if (!topic) return <main className="page"><p className="empty">No such topic.</p><Link href="/explore" className="btn">Explore</Link></main>;
  return <main className="page">
    <header className="page-top"><button className="round-btn" onClick={() => router.back()} aria-label="Back"><ChevronLeft /></button></header>
    <span className="kicker">Topic</span>
    <h1 className="title-lg">{topic}</h1>
    <LibrarySections scope={{ topic }} />
  </main>;
}
