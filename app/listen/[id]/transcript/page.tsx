"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { fmtTime, getEvent, getSpeaker, sampleTranscript } from "@/lib/data";
import { resolveTrack, usePlayer } from "@/components/player";
import { Avatar } from "@/components/ui";
import { ChevronDown, PauseIcon, PlayIcon, SearchIcon, ShareIcon, XIcon } from "@/components/icons";

/**
 * Transcript reader. Paragraphs are grouped by speaker with word-level timing,
 * mirroring the shape a JSONL live-transcript pipeline will produce.
 * The sample transcript loops every 80s against the player clock.
 */
export default function TranscriptPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const p = usePlayer();
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [follow, setFollow] = useState(true);
  const activeRef = useRef<HTMLParagraphElement | null>(null);

  useEffect(() => { if (p.track?.id !== id) p.load(id, false); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const track = p.track?.id === id ? p.track : resolveTrack(id);
  const live = track?.kind === "live";
  const clock = p.position % 80;

  // For live sessions, only show what has been "spoken" so far.
  const visible = useMemo(() => live ? sampleTranscript.filter(x => x.start <= clock) : sampleTranscript, [live, clock]);
  const activeIdx = visible.reduce((acc, para, i) => para.start <= clock ? i : acc, 0);

  useEffect(() => {
    if (follow && !query) activeRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [activeIdx, follow, query]);

  if (!track) return <main className="page"><p className="empty">No transcript available.</p></main>;
  const event = getEvent(track.session.eventSlug)!;
  const q = query.trim().toLowerCase();
  const matches = q ? sampleTranscript.reduce((n, para) => n + para.words.filter(w => w.w.toLowerCase().includes(q)).length, 0) : 0;

  return <main className="transcript">
    <header className="tx-top">
      <button className="round-btn ghost" onClick={() => router.back()} aria-label="Close transcript"><ChevronDown /></button>
      <div className="player-top-title"><small>{live ? "Live transcript" : "Transcript"}</small><strong>{track.title}</strong></div>
      <button className="round-btn ghost" onClick={() => setSearching(s => !s)} aria-label="Search transcript">{searching ? <XIcon /> : <SearchIcon />}</button>
    </header>

    {searching && <div className="tx-search">
      <SearchIcon size={18} />
      <input autoFocus value={query} onChange={e => setQuery(e.target.value)} placeholder="Search transcript" aria-label="Search transcript" />
      {q && <span>{matches} found</span>}
    </div>}

    <div className="tx-meta">
      <span>{event.title}</span>
      {live ? <span className="pill pill-live"><i className="live-dot" />Live</span> : <span className="pill">Recorded</span>}
    </div>

    <div className="tx-body" onTouchMove={() => setFollow(false)} onWheel={() => setFollow(false)}>
      {visible.map((para, i) => {
        const sp = getSpeaker(para.speakerId)!;
        const isActive = i === activeIdx;
        const prevSame = i > 0 && visible[i - 1].speakerId === para.speakerId;
        return <div key={i} className={`tx-para ${isActive ? "active" : ""}`}>
          {!prevSame && <div className="tx-speaker"><Avatar speaker={sp} size={28} /><strong>{sp.name}</strong><span>{sp.role}</span><time>{fmtTime(para.start)}</time></div>}
          <p ref={isActive ? activeRef : undefined}>
            {para.words.map((w, j) => {
              const hit = q && w.w.toLowerCase().includes(q);
              const spoken = w.t <= clock;
              return <span key={j} onClick={() => !live && p.seek(Math.floor(p.position / 80) * 80 + w.t)} className={`${hit ? "hit" : ""} ${isActive && spoken ? "spoken" : ""}`}>{w.w} </span>;
            })}
            {live && isActive && <span className="caret" />}
          </p>
        </div>;
      })}
    </div>

    {!follow && <button className="follow-btn" onClick={() => setFollow(true)}>Follow along</button>}

    <footer className="tx-dock">
      <button className="mini-btn" onClick={p.toggle} aria-label={p.playing ? "Pause" : "Play"}>{p.playing ? <PauseIcon size={20} /> : <PlayIcon size={20} />}</button>
      <div className="tx-dock-text"><strong>{fmtTime(p.position)}</strong><small>{live ? "Live captions" : `of ${fmtTime(track.duration)}`}</small></div>
      <button className="round-btn ghost" aria-label="Export transcript" title="Export arrives in a later work package" disabled><ShareIcon size={20} /></button>
    </footer>
    <p className="sample-note">Sample transcript — speech-to-text is not connected yet.</p>
  </main>;
}
