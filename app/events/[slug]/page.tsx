import { notFound } from "next/navigation";
import { events, getEvent } from "@/lib/data";
import { Programme } from "./programme";

export function generateStaticParams() {
  return events.map(e => ({ slug: e.slug }));
}

export default async function EventPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!getEvent(slug)) notFound();
  return <Programme slug={slug} />;
}
