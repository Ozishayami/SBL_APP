"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { getRecording, getSession, recordings, type Session, type Recording } from "@/lib/data";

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
  const rec = getRecording(id);
  if (rec) {
    const session = getSession(rec.sessionId);
    if (!session) return null;
    return { id, kind: "recording", session, recording: rec, title: rec.title, duration: rec.durationSec };
  }
  const session = getSession(id);
  if (session && session.status === "live" && session.delivery === "native") {
    return { id, kind: "live", session, title: session.title, duration: 3600 };
  }
  return null;
}

export type LiveStatus = { configured: boolean; status: "active" | "idle" | "disabled" | "unconfigured" | "error"; src: string | null };

export function PlayerProvider({ children }: { children: React.ReactNode }) {
  const [track, setTrack] = useState<Track | null>(null);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [rate, setRate] = useState(1);
  const [live, setLive] = useState<LiveStatus>({ configured: false, status: "unconfigured", src: null });
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Broadcast state comes from Mux (via /api/live/status), not from the schedule.
  useEffect(() => {
    let stop = false;
    const poll = () => fetch("/api/live/status").then(r => r.ok ? r.json() : null).then(j => { if (j && !stop) setLive(j); }).catch(() => {});
    poll();
    const t = setInterval(poll, 15000);
    return () => { stop = true; clearInterval(t); };
  }, []);

  const liveSrc = live.status === "active" && live.src ? live.src : LIVE_URL || null;
  const isLive = track?.kind === "live";
  const offline = isLive && !liveSrc && live.configured;
  const src = isLive ? liveSrc : null;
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
    if (!a || !src) return;
    let hls: { destroy: () => void } | null = null;
    let cancelled = false;
    if (src.endsWith(".m3u8") && !a.canPlayType("application/vnd.apple.mpegurl")) {
      import("hls.js").then(({ default: Hls }) => {
        if (cancelled || !Hls.isSupported()) return;
        const h = new Hls({ lowLatencyMode: true });
        h.loadSource(src); h.attachMedia(a); hls = h;
      });
    } else {
      a.src = src;
    }
    return () => { cancelled = true; hls?.destroy(); a.removeAttribute("src"); a.load(); };
  }, [src]);

  useEffect(() => {
    const a = audioRef.current;
    if (!a || !src) return;
    if (playing) a.play().catch(() => setPlaying(false)); else a.pause();
  }, [playing, src]);

  const load = useCallback((id: string, autoplay = true) => {
    if (track?.id === id) { if (autoplay) setPlaying(true); return; }
    const next = resolveTrack(id);
    if (!next) return;
    setTrack(next);
    setPosition(next.kind === "live" ? 1575 : next.recording?.progressSec ?? 0);
    setPlaying(autoplay);
  }, [track]);

  const value = useMemo<PlayerState>(() => ({
    track, playing, position, rate, simulated, offline, live, load,
    toggle: () => { if (!offline) setPlaying(p => !p); },
    seek: sec => setPosition(Math.max(0, Math.min(sec, track?.duration ?? 0))),
    skip: d => setPosition(p => Math.max(0, Math.min(p + d, track?.duration ?? 0))),
    cycleRate: () => setRate(r => RATES[(RATES.indexOf(r) + 1) % RATES.length]),
    close: () => { setPlaying(false); setTrack(null); },
  }), [track, playing, position, rate, simulated, offline, live, load]);

  return <Ctx.Provider value={value}>
    {children}
    {/* Background playback: the element lives in the root layout, so audio continues across pages. */}
    <audio ref={audioRef} preload="none" playsInline
      onTimeUpdate={e => { if (src) setPosition(1575 + e.currentTarget.currentTime); }}
      onError={() => { if (src) setPlaying(false); }} />
  </Ctx.Provider>;
}

export function usePlayer() {
  const v = useContext(Ctx);
  if (!v) throw new Error("usePlayer must be used inside PlayerProvider");
  return v;
}

export const continueListening = () => recordings.filter(r => r.progressSec > 0);
