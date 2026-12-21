import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import { getEvent } from "@/lib/data";
import { loadProgramme } from "@/lib/programme-store";
import { COOKIE, verifySession } from "@/lib/auth/session";
import { Programme } from "./programme";

export default async function EventPage({ params }: { params: Promise<{ slug: string }> }) {
  await loadProgramme();
  const { slug } = await params;
  const ev = getEvent(slug);
  if (!ev) notFound();
  // Drafts are organiser-only.
  if (ev.published === false && (await verifySession((await cookies()).get(COOKIE)?.value))?.r !== "organiser") notFound();
  return <Programme slug={slug} />;
}
