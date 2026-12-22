import Link from "next/link";
import { sessionsFor, type SblEvent } from "@/lib/data";
import { ownerLabel } from "@/lib/bodies";
import { EventMark } from "@/components/ui";

const order = { live: 0, upcoming: 1, ended: 2 } as const;
export const sortEvents = (list: SblEvent[]) => [...list].sort((a, b) => order[a.status] - order[b.status]);

export function stateOf(e: SblEvent): { cls: string; label: string } {
  if (e.published === false) return { cls: "draft", label: "Draft" };
  if (e.status === "live") return { cls: "live", label: "Happening now" };
  if (e.status === "ended") return { cls: "ended", label: "Ended" };
  return { cls: "upcoming", label: "Published" };
}

/** Events as a table: state, dates, venue, sessions, speakers. */
export function EventsTable({ events }: { events: SblEvent[] }) {
  return <table className="ops-table">
    <thead><tr><th>Event</th><th className="hide-sm">Body</th><th>State</th><th className="hide-sm">Dates</th><th className="num hide-sm">Sessions</th><th className="num hide-sm">Speakers</th></tr></thead>
    <tbody>{sortEvents(events).map(e => {
      const ss = sessionsFor(e.slug).filter(s => s.track !== "Break");
      const people = new Set(ss.flatMap(s => s.speakerIds));
      const st = stateOf(e);
      return <tr key={e.slug}>
        <td><span className="cell-event"><EventMark event={e} size={32} /><Link className="cell-link" href={`/organiser/programme/${e.slug}`}>{e.title}</Link></span></td>
        <td className="hide-sm">{ownerLabel(e)}</td>
        <td><span className={`state-tag ${st.cls}`}>{st.label}</span></td>
        <td className="hide-sm">{e.dateLabel || <span className="muted">Not set</span>}</td>
        <td className="num hide-sm">{ss.length}</td>
        <td className="num hide-sm">{people.size}</td>
      </tr>;
    })}</tbody>
  </table>;
}
