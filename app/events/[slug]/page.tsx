import { notFound } from "next/navigation";
import { events, getEvent } from "@/lib/data";
import { loadProgramme } from "@/lib/programme-store";
import { Programme } from "./programme";

export default async function EventPage({ params }: { params: Promise<{ slug: string }> }) {
  await loadProgramme();
  const { slug } = await params;
  if (!getEvent(slug)) notFound();
  return <Programme slug={slug} />;
}
