"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ownerLabel } from "@/lib/bodies";
import { fmtTime, getEvent, getSession } from "@/lib/data";
import type { SearchHit } from "@/lib/transcript-search";
import { EventMark } from "@/components/ui";

export type SaidState = { state: "idle" | "loading" | "ready" | "failed"; hits: SearchHit[] };
const FIRST = 3;

/** Search what was said in recordings, a moment after typing stops. */
export function useSaid(term: string): SaidState {
  const [r, setR] = useState<SaidState & { term: string }>({ state: "idle", hits: [], term: "" });
  useEffect(() => {
    if (term.length < 3) { setR({ state: "idle", hits: [], term }); return; }
    const stop = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(term)}`, { signal: stop.signal })
        .then(res => { if (!res.ok) throw new Error(String(res.status)); return res.json(); })
        .then((j: { hits: SearchHit[] }) => setR({ state: "ready", hits: j.hits, term }))
        .catch(() => { if (!stop.signal.aborted) setR({ state: "failed", hits: [], term }); });
    }, 350);
    return () => { clearTimeout(t); stop.abort(); };
  }, [term]);
  return r.term === term ? r : { state: term.length < 3 ? "idle" : "loading", hits: r.hits }; // keep the last results while the next load
}

export function SaidResults({ hits }: { hits: SearchHit[] }) {
  return <>{hits.map(h => <Hit key={h.recordingId} hit={h} />)}</>;
}

function Hit({ hit }: { hit: SearchHit }) {
  const [all, setAll] = useState(false);
  const ev = getEvent(getSession(hit.sessionId)?.eventSlug ?? "");
  if (!ev) return null;
  const list = all ? hit.moments : hit.moments.slice(0, FIRST);
  return <article className="said">
    <Link href={`/listen/${hit.recordingId}`} className="said-top">
      <EventMark event={ev} size={40} />
      <span className="row-body"><strong>{hit.title}</strong><span className="row-text">{ownerLabel(ev)} · {ev.shortTitle} · {hit.total} {hit.total === 1 ? "moment" : "moments"}</span></span>
    </Link>
    <ul>{list.map(m => <li key={m.t}><Link href={`/listen/${hit.recordingId}/transcript?t=${m.t}&e=${m.end}`}>
      <span className="said-who"><time>{fmtTime(m.t)}</time>{m.speaker}</span>
      <span className="said-text">{m.before} <mark>{m.match}</mark> {m.after}</span>
    </Link></li>)}</ul>
    {!all && hit.moments.length > FIRST && <button className="chip" onClick={() => setAll(true)}>{hit.total > hit.moments.length ? `Show the first ${hit.moments.length}` : `Show all ${hit.total}`}</button>}
  </article>;
}
