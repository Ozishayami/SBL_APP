"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { fmtTime, getEvent, sampleSegments, SAMPLE_LOOP } from "@/lib/data";
import { useLiveCaptions } from "@/components/live-captions";
import { displayFor, useLabelledSegments, useSpeakerLabels } from "@/components/speaker-labels";
import { findPhrase, toParagraphs } from "@/lib/transcript/model";
import { buildReplay, stateAt } from "@/lib/transcript/replay";
import { resolveTrack, usePlayer } from "@/components/player";
import { useTrackTranscript } from "@/components/transcript-source";
import { Avatar } from "@/components/ui";
import { useHighlights } from "@/components/bookmarks";
import { MAX_QUOTE_WORDS, quote } from "@/lib/quote";
import { highlightAt } from "@/lib/bookmarks";
import { ChevronDown, ChevronLeft, ChevronRight, PauseIcon, PlayIcon, SearchIcon, XIcon } from "@/components/icons";

const REPLAY = buildReplay(sampleSegments);

/**
 * Transcript reader built on the provider-independent transcript model.
 * Live: replays the event stream (interim text firms up into final text).
 * Recorded: full transcript, tap a word to seek. Passages can be copied by hand; there is no export.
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
  const wordRef = useRef<HTMLSpanElement | null>(null); // the word being spoken
  const [hitIdx, setHitIdx] = useState(0);
  const [answerSpan, setAnswerSpan] = useState<{ t: number; e: number } | null>(null); // from a Q&A answer link
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const hl = useHighlights();
  const [pending, setPending] = useState<{ start: number; end: number; words: number } | null>(null);
  const [selectedHl, setSelectedHl] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [liveSpeakers, setLiveSpeakers] = useState(false);

  // Uploaded recordings arrive a moment after the page opens: attach the player once they do.
  useEffect(() => { if (p.track?.id !== id && resolveTrack(id)) p.load(id, false); }, [id, p.catalogueVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  // A recording added since the app was opened isn't in the list yet.
  useEffect(() => { if (!resolveTrack(id)) p.refreshRecordings(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const track = p.track?.id === id ? p.track : resolveTrack(id);
  const live = track?.kind === "live";
  const source = useTrackTranscript(track);
  // Sample text loops every SAMPLE_LOOP seconds; real recordings use the real clock.
  // Live: real captions from the venue once they arrive, sample text before that.
  const captions = useLiveCaptions(live ? track?.session.id : undefined);
  const realLive = live && captions.active;
  const loop = source.sample ? Math.floor(p.position / SAMPLE_LOOP) * SAMPLE_LOOP : 0;
  const clock = realLive ? captions.end : p.position - loop;

  const raw = useMemo(() => realLive ? captions.segments : live && source.sample ? stateAt(REPLAY, clock) : source.segments, [realLive, captions.segments, live, clock, source.segments, source.sample]);
  const { labels } = useSpeakerLabels(track?.session.id, live ? 10000 : 0);
  const labelled = useLabelledSegments(raw, labels);
  const segments = labelled.segments;
  // Live: text flows without speaker names while speakers are still being
  // detected (live diarization is unreliable). Speaker breakdown is shown for
  // recordings; listeners can opt in to the live guess.
  const bySpeaker = !live || liveSpeakers;
  const paragraphs = useMemo(() => toParagraphs(segments, { bySpeaker }), [segments, bySpeaker]);
  const activeIdx = paragraphs.reduce((acc, para, i) => para.start <= clock ? i : acc, 0);
  const activePara = paragraphs[activeIdx];
  const activeWord = activePara ? activePara.words.reduce((acc, w, j) => w.start <= clock ? j : acc, 0) : -1;
  const searchOn = searching && query.trim() !== "";
  const hits = useMemo(() => searchOn ? findPhrase(paragraphs, query) : [], [paragraphs, query, searchOn]);
  // word key -> index of the hit it belongs to
  const hitOf = useMemo(() => { const m = new Map<string, number>(); hits.forEach(([a, b, n], h) => { for (let k = 0; k < n; k++) m.set(`${a}:${b + k}`, h); }); return m; }, [hits]);
  const current = hits.length ? Math.min(hitIdx, hits.length - 1) : -1;

  /**
   * Keep the spoken word in view. Following starts with the word in the middle of the
   * space between the header and the player; it then reads downwards and the page glides
   * it back to the middle once it is about five lines above the player.
   */
  const centre = (el: Element | null, smooth = true) => {
    if (!el) return;
    const head = document.querySelector(".tx-top")?.getBoundingClientRect().bottom ?? 0;
    const dock = document.querySelector(".tx-dock")?.getBoundingClientRect().top ?? window.innerHeight;
    const r = el.getBoundingClientRect();
    window.scrollTo({ top: window.scrollY + (r.top + r.height / 2) - (head + (dock - head) / 2), behavior: smooth ? "smooth" : "auto" });
  };
  const keepInView = (force: boolean) => {
    const el = wordRef.current ?? activeRef.current;
    if (!el) return;
    const head = document.querySelector(".tx-top")?.getBoundingClientRect().bottom ?? 0;
    const dock = document.querySelector(".tx-dock")?.getBoundingClientRect().top ?? window.innerHeight;
    const line = parseFloat(getComputedStyle(el).lineHeight) || 30;
    const r = el.getBoundingClientRect();
    if (force || r.bottom > dock - 5 * line || r.top < head + line) centre(el);
  };
  const followOn = follow && !searchOn && !pending && !selectedHl;
  const resumed = useRef(true);
  useEffect(() => { if (followOn) { keepInView(resumed.current); resumed.current = false; } else resumed.current = true; }, // eslint-disable-line react-hooks/exhaustive-deps
    [followOn, activeIdx, activeWord, segments.length]);

  // Scrolling by hand stops following; "Follow along" brings it back.
  useEffect(() => {
    const stop = () => setFollow(false);
    const keys = (e: KeyboardEvent) => { if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(e.key) && !(e.target instanceof HTMLInputElement)) stop(); };
    window.addEventListener("wheel", stop, { passive: true });
    window.addEventListener("touchmove", stop, { passive: true });
    window.addEventListener("keydown", keys);
    return () => { window.removeEventListener("wheel", stop); window.removeEventListener("touchmove", stop); window.removeEventListener("keydown", keys); };
  }, []);

  // Search: jump between results with < and >.
  useEffect(() => { setHitIdx(0); }, [query]);
  useEffect(() => {
    if (current < 0) return;
    const t = setTimeout(() => centre(bodyRef.current?.querySelector("span.hit-current") ?? null), 30);
    return () => clearTimeout(t);
  }, [current, hits]); // eslint-disable-line react-hooks/exhaustive-deps
  const step = (d: number) => hits.length && setHitIdx((current + d + hits.length) % hits.length);
  const closeSearch = () => { setSearching(false); setQuery(""); };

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

  // Copying by hand is fine for a passage, not for the whole transcript.
  useEffect(() => {
    const onCopy = (e: ClipboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      const q = quote(window.getSelection()?.toString() ?? "");
      if (!q.cut || !e.clipboardData) return;
      e.preventDefault();
      e.clipboardData.setData("text/plain", q.text);
      setToast(`Copied the first ${MAX_QUOTE_WORDS} words.`);
    };
    document.addEventListener("copy", onCopy);
    return () => document.removeEventListener("copy", onCopy);
  }, []);

  // Opened from Bookmarks or a Q&A answer with ?t=<seconds> (&e=<end>): jump there once
  // both the player and the transcript have loaded.
  const jump = useRef<number | null>(null);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const t = Number(q.get("t")), e = Number(q.get("e"));
    if (!Number.isFinite(t) || t <= 0) return;
    jump.current = t;
    setFollow(false);
    if (Number.isFinite(e) && e > t) setAnswerSpan({ t, e });
  }, []);
  const ready = p.track?.id === id;
  useEffect(() => {
    if (ready && !live && jump.current !== null) p.seek(jump.current);
  }, [ready, live]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const t = jump.current;
    if (t === null || scrolled || !paragraphs.length) return;
    // Re-centre a few times while the transcript settles (speaker names and photos load in).
    let tries = 0;
    const timer = setInterval(() => {
      const el = [...(bodyRef.current?.querySelectorAll<HTMLSpanElement>("span[data-s]") ?? [])].find(x => Number(x.dataset.s) >= t - 0.01);
      if (el) centre(el, false);
      if (++tries >= 8) { clearInterval(timer); if (el) setScrolled(true); }
    }, 150);
    return () => clearInterval(timer);
  }, [paragraphs.length, scrolled]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 3500); return () => clearTimeout(t); }, [toast]);


  if (!track) return <main className="page"><p className="empty">No transcript available.</p></main>;
  const event = getEvent(track.session.eventSlug)!;

  const wordsIn = (a: number, b: number) => segments.flatMap(sg => sg.words).filter(w => w.start >= a - 0.001 && w.end <= b + 0.001);
  const textFor = (a: number, b: number) => wordsIn(a, b).map(w => w.text).join(" ");
  const speakersIn = (a: number, b: number) => [...new Set(segments.filter(sg => sg.final && sg.words.some(w => w.start >= a - 0.001 && w.end <= b + 0.001)).map(sg => displayFor(labelled.who(sg.speaker)).name))].join(" & ");

  const saveHighlight = () => {
    if (!pending) return;
    if (pending.words > MAX_QUOTE_WORDS) { setToast(`Highlights can be up to ${MAX_QUOTE_WORDS} words.`); return; }
    const ok = hl.add({ trackId: track.id, sessionId: track.session.id, start: pending.start, end: pending.end, text: textFor(pending.start, pending.end), speaker: speakersIn(pending.start, pending.end) }, textFor);
    window.getSelection()?.removeAllRanges();
    setPending(null);
    setToast(ok ? "Saved to your bookmarks" : "Couldn't save on this device (storage is full or blocked)");
  };

  return <main className="transcript">
    <header className="tx-top">
      <button className="round-btn ghost" onClick={() => router.back()} aria-label="Close transcript"><ChevronDown /></button>
      <div className="player-top-title"><small>{live ? "Live transcript" : "Transcript"}</small><strong>{track.title}</strong></div>
      <button className="round-btn ghost" onClick={() => searching ? closeSearch() : setSearching(true)} aria-label={searching ? "Close search" : "Search transcript"}>{searching ? <XIcon /> : <SearchIcon />}</button>
      {searching && <div className="tx-search">
        <SearchIcon size={18} />
        <input autoFocus value={query} onChange={e => setQuery(e.target.value)} placeholder="Search transcript" aria-label="Search transcript" enterKeyHint="search"
          onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); step(e.shiftKey ? -1 : 1); } else if (e.key === "Escape") closeSearch(); }} />
        {query.trim() && <span className="tx-count" aria-live="polite">{hits.length ? `${current + 1} of ${hits.length}` : "No results"}</span>}
        {query.trim() && <div className="tx-step">
          <button type="button" onClick={() => step(-1)} disabled={!hits.length} aria-label="Previous result"><ChevronLeft size={18} /></button>
          <button type="button" onClick={() => step(1)} disabled={!hits.length} aria-label="Next result"><ChevronRight size={18} /></button>
        </div>}
      </div>}
    </header>

    <div className="tx-meta">
      <span>{event.title}</span>
      {live ? <span className="pill pill-live"><i className="live-dot" />Live</span> : <span className="pill">Recorded</span>}
    </div>
    {live && <div className="tx-flow-note">
      <span>{liveSpeakers ? "Speaker names are a live guess and may be wrong." : "Speaker names are added after the session."}</span>
      <label className="org-toggle small"><input type="checkbox" role="switch" className="switch" checked={liveSpeakers} onChange={e => setLiveSpeakers(e.target.checked)} /><span>Speakers</span></label>
    </div>}

    <div className="tx-body" ref={bodyRef}>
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
              const h = hitOf.get(`${i}:${j}`);
              const cls = [
                h === undefined ? "" : h === current ? "hit hit-current" : "hit",
                isActive && w.start <= clock ? "spoken" : "",
                isActive && j === activeWord ? "now" : "",
                answerSpan && w.start >= answerSpan.t && w.start < answerSpan.e ? "qa-span" : "",
                interim ? "interim" : "",
                mark ? (mark.id === selectedHl ? "hl hl-on" : "hl") : "",
              ].join(" ");
              const onClick = () => {
                if (window.getSelection()?.isCollapsed === false) return;
                if (mark) { setSelectedHl(mark.id === selectedHl ? null : mark.id); return; }
                setSelectedHl(null);
                if (!live) p.seek(loop + w.start);
              };
              return <span key={j} ref={isActive && j === activeWord ? wordRef : undefined} onClick={onClick} className={cls} {...(interim ? {} : { "data-s": w.start, "data-e": w.end })}>{w.text} </span>;
            })}
            {live && isActive && <span className="caret" />}
          </p>
        </div>;
      })}
      {!paragraphs.length && <p className="empty">{
        live ? "Waiting for the speaker…"
        : source.status === "loading" ? "Loading transcript…"
        : source.status === "limited" ? "You’ve opened a lot of transcripts in a short time. Try again in an hour."
        : source.status === "failed" ? "The transcript couldn't be made. Organisers can try again."
        : "The transcript is being prepared. It appears here a few minutes after the session."}</p>}
    </div>

    {!followOn && !pending && !selectedHl && paragraphs.length > 0 && <button className="follow-btn" onClick={() => { if (searchOn) closeSearch(); setAnswerSpan(null); setFollow(true); resumed.current = true; keepInView(true); }}>Follow along</button>}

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
    </footer>
    {source.sample && !realLive && <p className="sample-note">Sample transcript. Live captions appear here when organisers start captions at the venue.</p>}
  </main>;
}
