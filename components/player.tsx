"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { getRecording, getSession, recordings, type Session, type Recording } from "@/lib/data";

/** A real recording of the conference stream (from /api/recordings). */
export type LiveRecording = Recording & { real: true; src: string | null; createdMs: number };
type ApiRecording = { id: string; sessionId: string | null; eventSlug: string | null; title: string; durationSec: number; createdMs: number; hasTranscript: boolean; src: string | null };

// Client-side catalogue of real recordings and the organiser's on-air session,
// filled by PlayerProvider. resolveTrack reads it synchronously.
const catalogue = new Map<string, LiveRecording>();
let onAirSessionId: string | null = null;
export const realRecordings = () => [...catalogue.values()].sort((a, b) => b.createdMs - a.createdMs);
export const getAnyRecording = (id: string): Recording | LiveRecording | undefined => catalogue.get(id) ?? getRecording(id);
export const isReal = (r?: Recording): r is LiveRecording => Boolean(r && (r as LiveRecording).real);

/**
 * Audio playback state shared by the mini player and the full-screen player.
 *
 * Live sessions play the Mux live stream when the venue encoder is broadcasting
 * (MUX_LIVE_STREAM_ID), else NEXT_PUBLIC_CONFERENCE_AUDIO_URL if set. If a Mux stream
 * is configured but idle, the player shows the broadcast as offline.
 * With no stream configured at all (and for all sample recordings) playback is SIMULATED with a
 * clock so the interface can be designed and tested. `simulated` is exposed so
 * the UI can say so — this is not production playback.
 */

export type Track = {
  id: string; // session id for live, recording id for replays
  kind: "live" | "recording";
  session: Session;
  recording?: Recording;
  title: string;
  duration: number; // seconds; for live, elapsed window
};

type PlayerState = {
  track: Track | null;
  playing: boolean;
  position: number;
  rate: number;
  simulated: boolean;
  offline: boolean;
  live: LiveStatus;
  catalogueVersion: number;
  refreshRecordings: () => void;
  load: (id: string, autoplay?: boolean) => void;
  toggle: () => void;
  seek: (sec: number) => void;
  skip: (delta: number) => void;
  cycleRate: () => void;
  close: () => void;
};

const Ctx = createContext<PlayerState | null>(null);
const RATES = [1, 1.25, 1.5, 2, 0.75];
const LIVE_URL = process.env.NEXT_PUBLIC_CONFERENCE_AUDIO_URL || "";

export function resolveTrack(id: string): Track | null {
  const rec = getAnyRecording(id);
  if (rec) {
    const session = getSession(rec.sessionId);
    if (!session) return null;
    return { id, kind: "recording", session, recording: rec, title: rec.title, duration: rec.durationSec };
  }
  const session = getSession(id);
  if (session && (session.status === "live" || session.id === onAirSessionId) && session.delivery === "native") {
    return { id, kind: "live", session, title: session.title, duration: 3600 };
  }
  return null;
}

export type LiveStatus = { configured: boolean; status: "active" | "idle" | "disabled" | "unconfigured" | "error"; src: string | null; onAirSessionId?: string | null };

export function PlayerProvider({ children }: { children: React.ReactNode }) {
  const [track, setTrack] = useState<Track | null>(null);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [rate, setRate] = useState(1);
  const [live, setLive] = useState<LiveStatus>({ configured: false, status: "unconfigured", src: null });
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [catalogueVersion, setCatalogueVersion] = useState(0);
  const [retry, setRetry] = useState(0);
  // Playback failed (e.g. expired link): reconnect with the newest URL, at most 3 times.
  const fail = useCallback(() => setRetry(n => { if (n >= 3) { setPlaying(false); return n; } return n + 1; }), []);

  // Real recordings (signed, members-only URLs). Sample recordings stay in lib/data.
  const refreshRecordings = useCallback(() => {
    fetch("/api/recordings", { cache: "no-store" }).then(r => r.ok ? r.json() : null).then((j: { items: ApiRecording[] } | null) => {
      if (!j) return;
      catalogue.clear();
      for (const r of j.items) {
        if (!r.sessionId || !r.eventSlug) continue; // not linked to a session yet
        catalogue.set(r.id, {
          id: r.id, sessionId: r.sessionId, eventSlug: r.eventSlug, title: r.title, durationSec: r.durationSec,
          progressSec: 0, dateLabel: new Date(r.createdMs).toLocaleDateString("en-GB", { day: "numeric", month: "short" }),
          hasTranscript: r.hasTranscript, attendeesOnly: true, real: true, src: r.src, createdMs: r.createdMs,
        });
      }
      setCatalogueVersion(v => v + 1);
    }).catch(() => {});
  }, []);
  useEffect(() => { refreshRecordings(); }, [refreshRecordings]);

  // Broadcast state comes from Mux (via /api/live/status), not from the schedule.
  useEffect(() => {
    let stop = false;
    const poll = () => fetch("/api/live/status").then(r => r.ok ? r.json() : null).then((j: LiveStatus | null) => {
      if (!j || stop) return;
      if ((j.onAirSessionId ?? null) !== onAirSessionId) { onAirSessionId = j.onAirSessionId ?? null; setCatalogueVersion(v => v + 1); }
      setLive(j);
    }).catch(() => {});
    poll();
    const t = setInterval(poll, 15000);
    return () => { stop = true; clearInterval(t); };
  }, []);

  const liveSrc = live.status === "active" && live.src ? live.src : LIVE_URL || null;
  const isLive = track?.kind === "live";
  const offline = isLive && !liveSrc && live.configured;
  const recSrc = isReal(track?.recording) ? track.recording.src : null;
  const src = isLive ? liveSrc : recSrc;
  const realRecording = !isLive && Boolean(recSrc);
  // Signed URLs change every few hours; only reconnect when the stream itself
  // changes or playback fails, always with the newest URL.
  const srcKey = src?.split("?")[0] ?? null;
  const srcRef = useRef(src);
  srcRef.current = src;
  const simulated = !src && !offline;

  // Offline broadcast: nothing to play.
  useEffect(() => { if (offline) setPlaying(false); }, [offline]);

  // Simulated clock (sample recordings, or live with no stream configured at all)
  useEffect(() => {
    if (!playing || !track || !simulated) return;
    const t = setInterval(() => {
      setPosition(p => {
        const next = p + 0.25 * rate;
        if (next >= track.duration) { setPlaying(false); return track.duration; }
        return next;
      });
    }, 250);
    return () => clearInterval(t);
  }, [playing, track, rate, simulated]);

  // Attach the real stream: native HLS on Safari/iOS, hls.js elsewhere, plain src for MP3/AAC.
  useEffect(() => {
    const a = audioRef.current;
    const url = srcRef.current;
    if (!a || !srcKey || !url) return;
    let hls: { destroy: () => void } | null = null;
    let cancelled = false;
    const startAt = realRecording ? positionRef.current : 0;
    // The audio only loads on first play: apply wherever the listener has moved to by then
    // (a bookmark, a Q&A answer link, the scrubber), not where it was when the source was set.
    const seekStart = () => { const at = realRecording ? positionRef.current : 0; if (at > 0) a.currentTime = at; };
    if (srcKey.endsWith(".m3u8") && !a.canPlayType("application/vnd.apple.mpegurl")) {
      import("hls.js").then(({ default: Hls }) => {
        if (cancelled || !Hls.isSupported()) return;
        const h = new Hls({ lowLatencyMode: isLive, startPosition: startAt > 0 ? startAt : -1 });
        h.on(Hls.Events.ERROR, (_e: unknown, d: { fatal?: boolean }) => { if (d.fatal) fail(); });
        h.loadSource(url); h.attachMedia(a); hls = h;
      });
    } else {
      a.src = url;
      a.addEventListener("loadedmetadata", seekStart, { once: true });
    }
    if (playingRef.current) a.play().catch(() => {});
    return () => { cancelled = true; hls?.destroy(); a.removeAttribute("src"); a.load(); };
  }, [srcKey, retry]); // eslint-disable-line react-hooks/exhaustive-deps

  const playingRef = useRef(playing);
  playingRef.current = playing;
  const positionRef = useRef(position);
  positionRef.current = position;
  useEffect(() => {
    const a = audioRef.current;
    if (!a || !srcKey) return;
    if (playing) a.play().catch(() => setPlaying(false)); else a.pause();
  }, [playing, srcKey]);
  useEffect(() => { const a = audioRef.current; if (a && srcKey) a.playbackRate = rate; }, [rate, srcKey]);

  // Real recordings: seeking moves the audio element.
  const seekTo = useCallback((sec: number) => {
    const clamped = Math.max(0, Math.min(sec, track?.duration ?? 0));
    setPosition(clamped);
    const a = audioRef.current;
    if (a && realRecording && a.readyState > 0) a.currentTime = clamped;
  }, [track, realRecording]);

  const load = useCallback((id: string, autoplay = true) => {
    if (track?.id === id) { if (autoplay) setPlaying(true); return; }
    setRetry(0);
    const next = resolveTrack(id);
    if (!next) return;
    setTrack(next);
    setPosition(next.kind === "live" ? 1575 : next.recording?.progressSec ?? 0);
    setPlaying(autoplay);
  }, [track]);

  const value = useMemo<PlayerState>(() => ({
    track, playing, position, rate, simulated, offline, live, load, catalogueVersion, refreshRecordings,
    toggle: () => { if (!offline) setPlaying(p => !p); },
    seek: seekTo,
    skip: d => seekTo(positionRef.current + d),
    cycleRate: () => setRate(r => RATES[(RATES.indexOf(r) + 1) % RATES.length]),
    close: () => { setPlaying(false); setTrack(null); },
  }), [track, playing, position, rate, simulated, offline, live, load, catalogueVersion, refreshRecordings, seekTo]);

  return <Ctx.Provider value={value}>
    {children}
    {/* Background playback: the element lives in the root layout, so audio continues across pages. */}
    <audio ref={audioRef} preload="none" playsInline
      onTimeUpdate={e => { if (srcKey) setPosition((realRecording ? 0 : 1575) + e.currentTarget.currentTime); }}
      onEnded={() => setPlaying(false)}
      onError={() => { if (srcKey) fail(); }} />
  </Ctx.Provider>;
}

export function usePlayer() {
  const v = useContext(Ctx);
  if (!v) throw new Error("usePlayer must be used inside PlayerProvider");
  return v;
}

export const continueListening = () => recordings.filter(r => r.progressSec > 0);
