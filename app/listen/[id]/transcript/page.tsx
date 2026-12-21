"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { fmtTime, getEvent, sampleSegments, SAMPLE_LOOP } from "@/lib/data";
import { useLiveCaptions } from "@/components/live-captions";
import { displayFor, useLabelledSegments, useSpeakerLabels } from "@/components/speaker-labels";
import { search, toParagraphs, toWebVTT } from "@/lib/transcript/model";
import { buildReplay, stateAt } from "@/lib/transcript/replay";
import { resolveTrack, usePlayer } from "@/components/player";
import { useTrackTranscript } from "@/components/transcript-source";
import { Avatar } from "@/components/ui";
import { useHighlights } from "@/components/bookmarks";
import { highlightAt } from "@/lib/bookmarks";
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
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const hl = useHighlights();
  const [pending, setPending] = useState<{ start: number; end: number; words: number } | null>(null);
  const [selectedHl, setSelectedHl] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [liveSpeakers, setLiveSpeakers] = useState(false);

  useEffect(() => { if (p.track?.id !== id) p.load(id, false); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const track = p.track?.id === id ? p.track : resolveTrack(id);
  const live = track?.kind === "live";
  const source = useTrackTranscript(track);
  // Sample text loops every SAMPLE_LOOP seconds; real recordings use the real clock.
  // Live: real captions from the venue once they arrive, sample text before that.
  const captions = useLiveCaptions(live ? track?.session.id : undefined);
  const realLive = live && captions.active;
  const loop = source.sample ? Math.floor(p.position / SAMPLE_LOOP) * SAMPLE_LOOP : 0;
  const clock = realLive ? captions.end : p.position - loop;

  const raw = useMemo(() => realLive ? captions.segments : live ? stateAt(REPLAY, clock) : source.segments, [realLive, captions.segments, live, clock, source.segments]);
  const { labels } = useSpeakerLabels(track?.session.id, live ? 10000 : 0);
  const labelled = useLabelledSegments(raw, labels);
  const segments = labelled.segments;
  // Live: text flows without speaker names while speakers are still being
  // detected (live diarization is unreliable). Speaker breakdown is shown for
  // recordings; listeners can opt in to the live guess.
  const bySpeaker = !live || liveSpeakers;
  const paragraphs = useMemo(() => toParagraphs(segments, { bySpeaker }), [segments, bySpeaker]);
  const activeIdx = paragraphs.reduce((acc, para, i) => para.start <= clock ? i : acc, 0);
  const hits = useMemo(() => search(paragraphs, query), [paragraphs, query]);
  const hitSet = useMemo(() => new Set(hits.map(([a, b]) => `${a}:${b}`)), [hits]);

  useEffect(() => {
    if (follow && !query) activeRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [activeIdx, follow, query, segments.length]);

  // Turn the reader's text selection into a whole-word time range.
  useEffect(() => {
    const onSel = () => {
      const sel = window.getSelection();
      const body = bodyRef.current;
      if (!sel || sel.isCollapsed || !sel.rangeCount || !body) { setPending(null); return; }
      const range = sel.getRangeAt(0);
      if (!body.contains(range.commonAncestorContainer)) { setPending(null); return; }
      const spans = [...body.querySelectorAll<HTMLSpanElement>("span[data-s]")].filter(el => range.intersectsNode(el));
      if (!spans.length) { setPending(null); return; }
      const start = Math.min(...spans.map(el => Number(el.dataset.s)));
      const end = Math.max(...spans.map(el => Number(el.dataset.e)));
      setPending({ start, end, words: spans.length });
      setSelectedHl(null);
      setFollow(false);
    };
    document.addEventListener("selectionchange", onSel);
    return () => document.removeEventListener("selectionchange", onSel);
  }, []);

  // Opened from Bookmarks with ?t=<seconds>: jump there.
  useEffect(() => {
    const t = Number(new URLSearchParams(window.location.search).get("t"));
    if (!Number.isFinite(t) || t <= 0) return;
    setFollow(false);
    if (!live) p.seek(t);
    const timer = setTimeout(() => {
      const el = [...(bodyRef.current?.querySelectorAll<HTMLSpanElement>("span[data-s]") ?? [])].find(x => Number(x.dataset.s) >= t - 0.01);
      el?.scrollIntoView({ block: "center" });
    }, 300);
    return () => clearTimeout(timer);
  }, [live]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 3500); return () => clearTimeout(t); }, [toast]);

  useEffect(() => {
    if (!hits.length) return;
    document.querySelector(".tx-para p span.hit")?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [hits]);

  if (!track) return <main className="page"><p className="empty">No transcript available.</p></main>;
  const event = getEvent(track.session.eventSlug)!;

  const wordsIn = (a: number, b: number) => segments.flatMap(sg => sg.words).filter(w => w.start >= a - 0.001 && w.end <= b + 0.001);
  const textFor = (a: number, b: number) => wordsIn(a, b).map(w => w.text).join(" ");
  const speakersIn = (a: number, b: number) => [...new Set(segments.filter(sg => sg.final && sg.words.some(w => w.start >= a - 0.001 && w.end <= b + 0.001)).map(sg => displayFor(labelled.who(sg.speaker)).name))].join(" & ");

  const saveHighlight = () => {
    if (!pending) return;
    const ok = hl.add({ trackId: track.id, sessionId: track.session.id, start: pending.start, end: pending.end, text: textFor(pending.start, pending.end), speaker: speakersIn(pending.start, pending.end) }, textFor);
    window.getSelection()?.removeAllRanges();
    setPending(null);
    setToast(ok ? "Saved to your bookmarks" : "Couldn't save on this device (storage is full or blocked)");
  };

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
    {live && <div className="tx-flow-note">
      <span>{liveSpeakers ? "Speaker names are a live guess and may be wrong." : "Speaker names are added after the session."}</span>
      <label className="org-toggle small"><input type="checkbox" role="switch" className="switch" checked={liveSpeakers} onChange={e => setLiveSpeakers(e.target.checked)} /><span>Speakers</span></label>
    </div>}

    <div className="tx-body" ref={bodyRef} onTouchMove={() => setFollow(false)} onWheel={() => setFollow(false)}>
      {paragraphs.map((para, i) => {
        const sp = displayFor(labelled.who(para.speaker));
        const isActive = i === activeIdx;
        const prevSame = i > 0 && paragraphs[i - 1].speaker === para.speaker;
        return <div key={`${i}-${para.start}`} className={`tx-para ${isActive ? "active" : ""} ${bySpeaker ? "" : "flow"}`}>
          {bySpeaker && !prevSame && <div className="tx-speaker"><Avatar speaker={sp} size={28} /><strong>{sp.name}</strong>{sp.role && <span className={sp.confirmed ? "" : "unconfirmed"}>{sp.role}</span>}<time>{fmtTime(para.start)}</time></div>}
          <p ref={isActive ? activeRef : undefined}>
            {para.words.map((w, j) => {
              const interim = live && !para.final && j >= para.words.length - 3;
              const mark = interim ? undefined : highlightAt(hl.list, track.id, w.start, w.end);
              const cls = [
                hitSet.has(`${i}:${j}`) ? "hit" : "",
                isActive && w.start <= clock ? "spoken" : "",
                interim ? "interim" : "",
                mark ? (mark.id === selectedHl ? "hl hl-on" : "hl") : "",
              ].join(" ");
              const onClick = () => {
                if (window.getSelection()?.isCollapsed === false) return;
                if (mark) { setSelectedHl(mark.id === selectedHl ? null : mark.id); return; }
                setSelectedHl(null);
                if (!live) p.seek(loop + w.start);
              };
              return <span key={j} onClick={onClick} className={cls} {...(interim ? {} : { "data-s": w.start, "data-e": w.end })}>{w.text} </span>;
            })}
            {live && isActive && <span className="caret" />}
          </p>
        </div>;
      })}
      {!paragraphs.length && <p className="empty">{
        live ? "Waiting for the speaker…"
        : source.status === "loading" ? "Loading transcript…"
        : source.status === "failed" ? "The transcript couldn't be made. Organisers can try again."
        : "The transcript is being prepared. It appears here a few minutes after the session."}</p>}
    </div>

    {!follow && !pending && !selectedHl && <button className="follow-btn" onClick={() => setFollow(true)}>Follow along</button>}

    {pending && <div className="hl-bar" role="toolbar" aria-label="Highlight">
      <span>{pending.words} word{pending.words === 1 ? "" : "s"} selected</span>
      <button className="btn small" onMouseDown={e => e.preventDefault()} onClick={() => { window.getSelection()?.removeAllRanges(); setPending(null); }}>Cancel</button>
      <button className="btn small primary" onMouseDown={e => e.preventDefault()} onClick={saveHighlight}>Highlight</button>
    </div>}
    {!pending && selectedHl && <div className="hl-bar" role="toolbar" aria-label="Highlight options">
      <Link href="/profile?tab=bookmarks" className="btn small">Bookmarks</Link>
      <button className="btn small danger" onClick={() => { hl.remove(selectedHl); setSelectedHl(null); setToast("Highlight removed"); }}>Remove highlight</button>
    </div>}
    {toast && <div className="hl-toast" role="status">{toast}{toast.startsWith("Saved") && <Link href="/profile?tab=bookmarks">View</Link>}</div>}

    <footer className="tx-dock">
      <button className="mini-btn" onClick={p.toggle} disabled={p.offline} aria-label={p.playing ? "Pause" : "Play"}>{p.playing ? <PauseIcon size={20} /> : <PlayIcon size={20} />}</button>
      <div className="tx-dock-text"><strong>{fmtTime(p.position)}</strong><small>{live ? "Live captions" : `of ${fmtTime(track.duration)}`}</small></div>
      <button className="round-btn ghost" aria-label="Download subtitles (WebVTT)" title="Download subtitles (.vtt)" onClick={exportVtt} disabled={live}><ShareIcon size={20} /></button>
    </footer>
    {((live && !realLive) || (!live && source.sample)) && <p className="sample-note">Sample transcript. Live captions appear here when organisers start captions at the venue.</p>}
  </main>;
}
