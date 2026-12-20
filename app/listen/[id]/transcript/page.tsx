"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { fmtTime, getEvent, sampleSegments, SAMPLE_LOOP } from "@/lib/data";
import { displayFor, useLabelledSegments, useSpeakerLabels } from "@/components/speaker-labels";
import { search, toParagraphs, toWebVTT } from "@/lib/transcript/model";
import { buildReplay, stateAt } from "@/lib/transcript/replay";
import { resolveTrack, usePlayer } from "@/components/player";
import { Avatar } from "@/components/ui";
import { ChevronDown, PauseIcon, PlayIcon, SearchIcon, ShareIcon, XIcon } from "@/components/icons";

const REPLAY = buildReplay(sampleSegments);

/**
 * Transcript reader built on the provider-independent transcript model.
 * Live: replays the event stream (interim text firms up into final text).
 * Recorded: full transcript, tap a word to seek, export WebVTT subtitles.
 * Content is SAMPLE text until a broadcast and Deepgram worker are connected.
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
  const loop = Math.floor(p.position / SAMPLE_LOOP) * SAMPLE_LOOP;
  const clock = p.position - loop;

  const raw = useMemo(() => live ? stateAt(REPLAY, clock) : sampleSegments, [live, clock]);
  const { labels } = useSpeakerLabels(track?.session.id, live ? 10000 : 0);
  const labelled = useLabelledSegments(raw, labels);
  const segments = labelled.segments;
  const paragraphs = useMemo(() => toParagraphs(segments), [segments]);
  const activeIdx = paragraphs.reduce((acc, para, i) => para.start <= clock ? i : acc, 0);
  const hits = useMemo(() => search(paragraphs, query), [paragraphs, query]);
  const hitSet = useMemo(() => new Set(hits.map(([a, b]) => `${a}:${b}`)), [hits]);

  useEffect(() => {
    if (follow && !query) activeRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [activeIdx, follow, query, segments.length]);

  useEffect(() => {
    if (!hits.length) return;
    document.querySelector(".tx-para p span.hit")?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [hits]);

  if (!track) return <main className="page"><p className="empty">No transcript available.</p></main>;
  const event = getEvent(track.session.eventSlug)!;

  const exportVtt = () => {
    const vtt = toWebVTT(segments, { speakerName: i => displayFor(labelled.who(i)).name });
    const url = URL.createObjectURL(new Blob([vtt], { type: "text/vtt" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `${track.session.id}.vtt` });
    a.click();
    URL.revokeObjectURL(url);
  };

  return <main className="transcript">
    <header className="tx-top">
      <button className="round-btn ghost" onClick={() => router.back()} aria-label="Close transcript"><ChevronDown /></button>
      <div className="player-top-title"><small>{live ? "Live transcript" : "Transcript"}</small><strong>{track.title}</strong></div>
      <button className="round-btn ghost" onClick={() => setSearching(s => !s)} aria-label="Search transcript">{searching ? <XIcon /> : <SearchIcon />}</button>
    </header>

    {searching && <div className="tx-search">
      <SearchIcon size={18} />
      <input autoFocus value={query} onChange={e => setQuery(e.target.value)} placeholder="Search transcript" aria-label="Search transcript" />
      {query.trim() && <span>{hits.length} found</span>}
    </div>}

    <div className="tx-meta">
      <span>{event.title}</span>
      {live ? <span className="pill pill-live"><i className="live-dot" />Live</span> : <span className="pill">Recorded</span>}
    </div>

    <div className="tx-body" onTouchMove={() => setFollow(false)} onWheel={() => setFollow(false)}>
      {paragraphs.map((para, i) => {
        const sp = displayFor(labelled.who(para.speaker));
        const isActive = i === activeIdx;
        const prevSame = i > 0 && paragraphs[i - 1].speaker === para.speaker;
        return <div key={`${i}-${para.start}`} className={`tx-para ${isActive ? "active" : ""}`}>
          {!prevSame && <div className="tx-speaker"><Avatar speaker={sp} size={28} /><strong>{sp.name}</strong>{sp.role && <span className={sp.confirmed ? "" : "unconfirmed"}>{sp.role}</span>}<time>{fmtTime(para.start)}</time></div>}
          <p ref={isActive ? activeRef : undefined}>
            {para.words.map((w, j) => {
              const cls = [
                hitSet.has(`${i}:${j}`) ? "hit" : "",
                isActive && w.start <= clock ? "spoken" : "",
                live && !para.final && j >= para.words.length - 3 ? "interim" : "",
              ].join(" ");
              return <span key={j} onClick={() => !live && p.seek(loop + w.start)} className={cls}>{w.text} </span>;
            })}
            {live && isActive && <span className="caret" />}
          </p>
        </div>;
      })}
      {!paragraphs.length && <p className="empty">Waiting for the speaker…</p>}
    </div>

    {!follow && <button className="follow-btn" onClick={() => setFollow(true)}>Follow along</button>}

    <footer className="tx-dock">
      <button className="mini-btn" onClick={p.toggle} disabled={p.offline} aria-label={p.playing ? "Pause" : "Play"}>{p.playing ? <PauseIcon size={20} /> : <PlayIcon size={20} />}</button>
      <div className="tx-dock-text"><strong>{fmtTime(p.position)}</strong><small>{live ? "Live captions" : `of ${fmtTime(track.duration)}`}</small></div>
      <button className="round-btn ghost" aria-label="Download subtitles (WebVTT)" title="Download subtitles (.vtt)" onClick={exportVtt} disabled={live}><ShareIcon size={20} /></button>
    </footer>
    <p className="sample-note">Sample transcript. Real captions appear once the live Deepgram worker is connected to a broadcast.</p>
  </main>;
}
