import Link from "next/link";
import { events, isSampleProgramme } from "@/lib/data";
import { loadProgramme } from "@/lib/programme-store";
import { EventsTable } from "../events-table";

export const dynamic = "force-dynamic";

/** All events. Each opens its console (overview, programme, details, updates, sponsors). */
export default async function EventsPage() {
  await loadProgramme(true);
  return <main className="page organiser">
    <div className="ops-head">
      <div><h1>Events</h1><p>Set up events and their sessions. New events stay as drafts until you publish them.</p></div>
      <div className="ops-actions"><Link className="btn primary" href="/organiser/programme/new">New event</Link></div>
    </div>
    <section className="section">
      {isSampleProgramme
        ? <p className="ops-empty">No events yet. Members see the sample programme until you create the first one.</p>
        : <EventsTable events={events} />}
    </section>
  </main>;
}
