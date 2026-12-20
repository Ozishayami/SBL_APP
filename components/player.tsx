"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { getRecording, getSession, recordings, type Session, type Recording } from "@/lib/data";

/**
 * Audio playback state shared by the mini player and the full-screen player.
 *
 * Live sessions play NEXT_PUBLIC_CONFERENCE_AUDIO_URL when it is set.
 * Without a stream (and for all sample recordings) playback is SIMULATED with a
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

export function PlayerProvider({ children }: { children: React.ReactNode }) {
  const [track, setTrack] = useState<Track | null>(null);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [rate, setRate] = useState(1);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const simulated = !(track?.kind === "live" && LIVE_URL);

  // Simulated clock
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

  // Real audio element for a configured live stream
  useEffect(() => {
    const a = audioRef.current;
    if (!a || simulated) return;
    if (playing) a.play().catch(() => setPlaying(false)); else a.pause();
  }, [playing, simulated]);

  const load = useCallback((id: string, autoplay = true) => {
    if (track?.id === id) { if (autoplay) setPlaying(true); return; }
    const next = resolveTrack(id);
    if (!next) return;
    setTrack(next);
    setPosition(next.kind === "live" ? 1575 : next.recording?.progressSec ?? 0);
    setPlaying(autoplay);
  }, [track]);

  const value = useMemo<PlayerState>(() => ({
    track, playing, position, rate, simulated, load,
    toggle: () => setPlaying(p => !p),
    seek: sec => setPosition(Math.max(0, Math.min(sec, track?.duration ?? 0))),
    skip: d => setPosition(p => Math.max(0, Math.min(p + d, track?.duration ?? 0))),
    cycleRate: () => setRate(r => RATES[(RATES.indexOf(r) + 1) % RATES.length]),
    close: () => { setPlaying(false); setTrack(null); },
  }), [track, playing, position, rate, simulated, load]);

  return <Ctx.Provider value={value}>
    {children}
    {track?.kind === "live" && LIVE_URL ? <audio ref={audioRef} src={LIVE_URL} preload="none" /> : null}
  </Ctx.Provider>;
}

export function usePlayer() {
  const v = useContext(Ctx);
  if (!v) throw new Error("usePlayer must be used inside PlayerProvider");
  return v;
}

export const continueListening = () => recordings.filter(r => r.progressSec > 0);
