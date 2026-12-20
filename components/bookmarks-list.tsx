"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { fmtTime, getEvent, getSession, getRecording } from "@/lib/data";
import { groupBySession, type Highlight } from "@/lib/bookmarks";
import { useHighlights } from "./bookmarks";
import { EventMark } from "./ui";
import { PlayIcon, TranscriptIcon } from "./icons";

export function BookmarksList() {
  const hl = useHighlights();
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [removed, setRemoved] = useState<Highlight | null>(null);
  useEffect(() => { if (!removed) return; const t = setTimeout(() => setRemoved(null), 6000); return () => clearTimeout(t); }, [removed]);

  if (!hl.ready) return null;
  const q = query.trim().toLowerCase();
  const list = q ? hl.list.filter(h => `${h.text} ${h.speaker} ${h.note ?? ""}`.toLowerCase().includes(q)) : hl.list;
  const groups = groupBySession(list);

  const undo = removed && <div className="hl-toast bottom" role="status">Bookmark deleted<button onClick={() => { hl.restore(removed); setRemoved(null); }}>Undo</button></div>;

  if (!hl.list.length) return <div className="bm-empty">
    <strong>No bookmarks yet</strong>
    <p>While reading a transcript, select any passage and tap <b>Highlight</b>. It will appear here.</p>
    <Link href="/recordings" className="btn">Browse recordings</Link>
    {undo}
  </div>;

  return <div className="bm">
    <label className="search small-search">
      <input value={query} onChange={e => setQuery(e.target.value)} placeholder={`Search ${hl.list.length} bookmark${hl.list.length === 1 ? "" : "s"}`} aria-label="Search bookmarks" />
    </label>

    {groups.map(g => {
      const session = getSession(g.sessionId);
      const event = session ? getEvent(session.eventSlug) : undefined;
      const title = getRecording(g.trackId)?.title ?? session?.title ?? "Session";
      return <section key={g.trackId} className="bm-group">
        <Link href={`/listen/${g.trackId}/transcript`} className="bm-group-head">
          {event && <EventMark event={event} size={36} />}
          <span><strong>{title}</strong><small>{event?.shortTitle} · {g.items.length} highlight{g.items.length === 1 ? "" : "s"}</small></span>
        </Link>
        <ul>{g.items.map(h => <li key={h.id} className="bm-item">
          <blockquote>{h.text}</blockquote>
          <div className="bm-meta"><span>{h.speaker}</span><span>{fmtTime(h.start)}</span><span>{new Date(h.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}</span></div>
          {editing === h.id
            ? <textarea className="bm-note-input" autoFocus defaultValue={h.note ?? ""} maxLength={1000} placeholder="Add a note"
                onBlur={e => { hl.note(h.id, e.target.value.trim()); setEditing(null); }} aria-label="Note" />
            : h.note ? <p className="bm-note" onClick={() => setEditing(h.id)}>{h.note}</p> : null}
          <div className="bm-actions">
            <Link href={`/listen/${h.trackId}?t=${h.start}`} className="chip"><PlayIcon size={11} /> Play</Link>
            <Link href={`/listen/${h.trackId}/transcript?t=${h.start}`} className="chip"><TranscriptIcon size={13} /> In transcript</Link>
            {editing !== h.id && <button className="chip" onClick={() => setEditing(h.id)}>{h.note ? "Edit note" : "Add note"}</button>}
            <button className="chip danger" onClick={() => { hl.remove(h.id); setRemoved(h); }}>Delete</button>
          </div>
        </li>)}</ul>
      </section>;
    })}
    {q && !groups.length && <p className="empty">No bookmarks match “{query}”.</p>}

    {undo}
    <p className="sample-note">Bookmarks are saved on this device. They will sync to your account once sign-in is available.</p>
  </div>;
}
