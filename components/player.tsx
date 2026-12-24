"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { NATIVE_PAUSE, reportPlayback } from "@/lib/native";
import { countListening, flushUsage, heard, stoppedListening } from "@/lib/usage";
import { readProgress, savePosition } from "@/lib/progress";
import { getRecording, getSession, isSampleProgramme, recordings, type Session, type Recording } from "@/lib/data";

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
  refreshRecordings: () => Promise<void>;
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
  // Real recordings (signed, members-only URLs). Sample recordings stay in lib/data.
  const refreshRecordings = useCallback(() => {
    return fetch("/api/recordings", { cache: "no-store" }).then(r => r.ok ? r.json() : null).then((j: { items: ApiRecording[] } | null) => {
      if (!j) return;
      fetchedAt.current = Date.now();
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
  const fetchedAt = useRef(0);
  useEffect(() => { refreshRecordings(); }, [refreshRecordings]);
  // Playback links last a few hours. An app left open in the background gets new ones (and new recordings) when it comes back.
  useEffect(() => {
    const onVis = () => { if (!document.hidden && Date.now() - fetchedAt.current > 5 * 60_000) refreshRecordings(); };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [refreshRecordings]);

  // Playback failed (e.g. expired link): get new links and reconnect, at most 3 times.
  const fail = useCallback(() => {
    refreshRecordings().then(() => setRetry(n => { if (n >= 3) { setPlaying(false); return n; } return n + 1; }));
  }, [refreshRecordings]);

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
  const recSrc = isReal(track?.recording) ? catalogue.get(track.id)?.src ?? track.recording.src : null; // newest link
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
        const next = p + 0.25 * (isLive ? 1 : rate);
        if (next >= track.duration) { setPlaying(false); return track.duration; }
        return next;
      });
    }, 250);
    return () => clearInterval(t);
  }, [playing, track, rate, isLive, simulated]);

  // Attach the real stream: native HLS on Safari/iOS, hls.js elsewhere, plain src for MP3/AAC.
  useEffect(() => {
    const a = audioRef.current;
    const url = srcRef.current;
    if (!a || !srcKey || !url) return;
    let hls: { destroy: () => void } | null = null;
    let cancelled = false;
    // The audio only loads on first play: apply wherever the listener has moved to by then
    // (a bookmark, a Q&A answer link, the scrubber), not where it was when the source was set.
    const seekStart = () => { const at = realRecording ? positionRef.current : 0; if (at > 0) a.currentTime = at; };
    if (srcKey.endsWith(".m3u8") && !a.canPlayType("application/vnd.apple.mpegurl")) {
      a.addEventListener("loadedmetadata", seekStart, { once: true });
      import("hls.js").then(({ default: Hls }) => {
        if (cancelled || !Hls.isSupported()) return;
        const startAt = realRecording ? positionRef.current : 0;
        const h = new Hls({ lowLatencyMode: isLive, startPosition: startAt > 0 ? startAt : -1 });
        h.on(Hls.Events.ERROR, (_e: unknown, d: { fatal?: boolean }) => { if (d.fatal) fail(); });
        // Attaching cancels any play() asked for before the stream was there.
        h.on(Hls.Events.MANIFEST_PARSED, () => { if (playingRef.current) a.play().catch(() => {}); });
        h.loadSource(url); h.attachMedia(a); hls = h;
      });
    } else {
      a.src = url;
      a.addEventListener("loadedmetadata", seekStart, { once: true });
    }
    if (playingRef.current) a.play().catch(() => {});
    return () => { cancelled = true; a.removeEventListener("loadedmetadata", seekStart); hls?.destroy(); a.removeAttribute("src"); a.load(); };
  }, [srcKey, retry]); // eslint-disable-line react-hooks/exhaustive-deps

  const playingRef = useRef(playing);
  playingRef.current = playing;
  const positionRef = useRef(position);
  positionRef.current = position;
  useEffect(() => {
    const a = audioRef.current;
    if (!a || !srcKey) return;
    // Only a blocked play() (no tap yet) means "not playing". Others are a source being swapped or
    // reconnected, which carries on by itself; fail() gives up after a few tries.
    if (playing) a.play().catch((e: Error) => { if (e.name === "NotAllowedError") setPlaying(false); }); else a.pause();
  }, [playing, srcKey]);
  // Remember where the listener is, for "Continue listening": every few seconds, on pause, and on leaving the app.
  const saved = useRef(0);
  const realId = realRecording && track ? track.id : null, duration = track?.duration ?? 0;
  useEffect(() => { saved.current = positionRef.current; }, [realId]);
  useEffect(() => {
    if (!realId || Math.abs(position - saved.current) < (playing ? 5 : 1)) return;
    saved.current = position;
    savePosition(realId, position, duration);
  }, [realId, duration, playing, position]);
  useEffect(() => {
    if (!realId) return;
    const flush = () => { if (document.hidden && positionRef.current !== saved.current) savePosition(realId, positionRef.current, duration); };
    document.addEventListener("visibilitychange", flush);
    return () => document.removeEventListener("visibilitychange", flush);
  }, [realId, duration]);

  // Count real listening for the organisers' numbers.
  const tick = useRef({ wall: 0, audio: 0 });
  const count = (audio: number) => {
    const wall = Date.now(), was = tick.current;
    tick.current = { wall, audio };
    if (was.wall && playingRef.current && track) countListening(track.session.id, track.kind, heard(wall - was.wall, audio - was.audio, audioRef.current?.playbackRate ?? 1));
  };
  useEffect(() => { tick.current = { wall: 0, audio: 0 }; if (!playing || !srcKey) return; return () => stoppedListening(); }, [playing, srcKey]);
  useEffect(() => {
    const hide = () => { if (document.hidden) flushUsage(); };
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, []);

  // Android app: keep running in the background while real audio plays; Pause in its notification pauses here.
  const nowPlaying = playing && srcKey ? track?.title ?? "" : null;
  useEffect(() => { reportPlayback(nowPlaying); }, [nowPlaying]);
  useEffect(() => {
    const pause = () => setPlaying(false);
    window.addEventListener(NATIVE_PAUSE, pause);
    return () => window.removeEventListener(NATIVE_PAUSE, pause);
  }, []);
  // Loading a source resets playbackRate to defaultPlaybackRate, so set both. A live broadcast always
  // plays at normal speed: faster would keep running out of audio.
  const speed = isLive ? 1 : rate;
  useEffect(() => { const a = audioRef.current; if (a && srcKey) { a.defaultPlaybackRate = speed; a.playbackRate = speed; } }, [speed, srcKey]);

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
    setPosition(next.kind === "live" ? (isSampleProgramme ? 1575 : 0) : next.recording ? progressOf(next.recording) : 0); // recordings resume
    setPlaying(autoplay);
  }, [track]);

  const value = useMemo<PlayerState>(() => ({
    track, playing, position, rate: isLive ? 1 : rate, simulated, offline, live, load, catalogueVersion, refreshRecordings,
    toggle: () => {
      if (offline) return;
      if (!playing && retry >= 3) setRetry(0); // gave up after errors: pressing play reconnects
      setPlaying(p => !p);
    },
    seek: seekTo,
    skip: d => seekTo(positionRef.current + d),
    cycleRate: () => setRate(r => RATES[(RATES.indexOf(r) + 1) % RATES.length]),
    close: () => { setPlaying(false); setTrack(null); },
  }), [track, playing, position, rate, retry, isLive, simulated, offline, live, load, catalogueVersion, refreshRecordings, seekTo]);

  return <Ctx.Provider value={value}>
    {children}
    {/* Background playback: the element lives in the root layout, so audio continues across pages. */}
    <audio ref={audioRef} preload="none" playsInline
      onTimeUpdate={e => {
        if (!srcKey || !e.currentTarget.readyState) return; // not the reset to 0 while a source is swapped
        count(e.currentTarget.currentTime);
        setPosition((realRecording ? 0 : 1575) + e.currentTarget.currentTime);
      }}
      onEnded={() => { setPlaying(false); if (realId) savePosition(realId, duration, duration); }}
      onError={() => { if (srcKey) fail(); }} />
  </Ctx.Provider>;
}

export function usePlayer() {
  const v = useContext(Ctx);
  if (!v) throw new Error("usePlayer must be used inside PlayerProvider");
  return v;
}

/** Seconds already played of a recording. */
export const progressOf = (r: Recording) => isReal(r) ? readProgress()[r.id]?.pos ?? 0 : r.progressSec;
/** Recordings started but not finished, most recently played first. */
export function continueListening(): Recording[] {
  const seen = readProgress();
  const real = realRecordings().filter(r => seen[r.id] && getSession(r.sessionId)).sort((a, b) => seen[b.id]!.at - seen[a.id]!.at);
  return [...real, ...recordings.filter(r => r.progressSec > 0)].slice(0, 10);
}
