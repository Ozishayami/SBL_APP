"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { getSession } from "@/lib/data";
import { api } from "@/components/interact";
import { DeepgramLiveMapper, deepgramBrowserUrl } from "@/lib/transcript/deepgram";
import { toParagraphs, plainText, type Segment, type TranscriptEvent } from "@/lib/transcript/model";
import { ChevronLeft } from "@/components/icons";

type Status = "idle" | "starting" | "live" | "reconnecting" | "stopping" | "error";

/**
 * Venue captions: open on a laptop connected to the sound desk. The browser
 * streams the audio straight to Deepgram (with a short-lived token) and posts
 * the text to the app, where members read it live under the session.
 */
export default function CaptionsPage() {
  const { id } = useParams<{ id: string }>();
  const session = getSession(id);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState("");
  const [level, setLevel] = useState(0);
  const [preview, setPreview] = useState<Segment[]>([]);
  const run = useRef<{ stop: () => void } | null>(null);

  const listDevices = async () => {
    const all = await navigator.mediaDevices?.enumerateDevices().catch(() => []) ?? [];
    setDevices(all.filter(d => d.kind === "audioinput"));
  };
  useEffect(() => { listDevices(); return () => run.current?.stop(); }, []);

  if (!session) return <main className="page organiser"><p className="empty">Unknown session.</p></main>;

  const start = async () => {
    setError(""); setStatus("starting");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: deviceId ? { exact: deviceId } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: true } });
    } catch {
      setStatus("error"); setError("The browser couldn't use the microphone / audio input. Allow access and try again."); return;
    }
    listDevices(); // labels appear once permission is granted

    // Input level meter
    const ac = new AudioContext();
    const an = ac.createAnalyser(); an.fftSize = 512;
    ac.createMediaStreamSource(stream).connect(an);
    const buf = new Uint8Array(an.fftSize);
    const meter = setInterval(() => { an.getByteTimeDomainData(buf); let m = 0; for (const v of buf) m = Math.max(m, Math.abs(v - 128)); setLevel(m / 128); }, 150);

    const startedAt = Date.now();
    const segs = new Map<string, Segment>();
    let queue: TranscriptEvent[] = [];
    let stopped = false;
    let everLive = false;
    let ws: WebSocket | null = null;
    let rec: MediaRecorder | null = null;
    let keepAlive: ReturnType<typeof setInterval> | undefined;

    const flush = async () => {
      if (!queue.length) return;
      const batch = queue; queue = [];
      const r = await api(`/api/sessions/${id}/captions`, { method: "POST", body: JSON.stringify({ events: batch }) }).catch(() => null);
      if (!r?.ok) queue = [...batch, ...queue].slice(-1000); // retry next tick
    };
    const flusher = setInterval(flush, 800);

    const connect = async () => {
      if (stopped) return;
      const t = await api<{ token: string }>("/api/admin/captions/token", { method: "POST" });
      if (stopped) return; // stopped while the token was on its way
      if (!t.ok) {
        // Mid-session the venue network may be down for a while: keep trying. (Refusals such as 403 won't change.)
        if (everLive && (t.status === 0 || t.status === 429 || t.status >= 500)) { setTimeout(connect, 3000); return; }
        setStatus("error"); setError(t.data.error ?? "Could not start captions."); cleanup(); return;
      }
      const mapper = new DeepgramLiveMapper((Date.now() - startedAt) / 1000, `L${Date.now().toString(36)}`);
      ws = new WebSocket(deepgramBrowserUrl(), ["bearer", t.data.token]);
      ws.onopen = () => {
        if (stopped) { ws?.close(); return; }
        everLive = true;
        setStatus("live");
        const type = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find(m => MediaRecorder.isTypeSupported(m));
        rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
        rec.ondataavailable = e => { if (e.data.size && ws?.readyState === WebSocket.OPEN) ws.send(e.data); };
        rec.start(250);
        keepAlive = setInterval(() => { if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "KeepAlive" })); }, 8000);
      };
      ws.onmessage = m => {
        const events = mapper.handle(JSON.parse(String(m.data)));
        if (!events.length) return;
        queue.push(...events);
        for (const e of events) {
          if (e.op === "insert" || e.op === "update") segs.set(e.segment.id, e.segment);
          else if (e.op === "delete") segs.delete(e.id);
        }
        setPreview([...segs.values()].sort((a, b) => a.start - b.start).slice(-40));
      };
      ws.onclose = () => {
        if (rec?.state === "recording") rec.stop();
        clearInterval(keepAlive);
        if (!stopped) { setStatus("reconnecting"); setTimeout(connect, 1500); } // new recorder = new file header
        else finished();
      };
      ws.onerror = () => { /* onclose follows */ };
    };

    let finished = () => { flush(); };
    const cleanup = () => {
      stopped = true;
      clearInterval(meter); clearInterval(flusher); clearInterval(keepAlive);
      const s = ws;
      if (s?.readyState === WebSocket.OPEN) {
        // Send the last bit of audio, then let Deepgram return the last words; it closes the connection itself.
        const end = () => { if (s.readyState === WebSocket.OPEN) s.send(JSON.stringify({ type: "CloseStream" })); };
        if (rec?.state === "recording") { rec.onstop = end; rec.stop(); } else end();
        setTimeout(() => s.close(), 4000);
      } else s?.close();
      stream.getTracks().forEach(t => t.stop());
      ac.close().catch(() => {});
      flush();
      setLevel(0);
    };
    run.current = { stop: () => {
      if (stopped) return;
      const open = ws?.readyState === WebSocket.OPEN;
      if (open) finished = () => { finished = () => {}; flush().then(() => setStatus("idle")); };
      setStatus(open ? "stopping" : "idle");
      cleanup();
    } };
    connect();
  };

  const clear = async () => {
    if (!confirm("Clear all captions for this session? Use this after a sound check.")) return;
    await api(`/api/sessions/${id}/captions`, { method: "DELETE" });
    setPreview([]);
  };

  const running = status === "live" || status === "starting" || status === "reconnecting" || status === "stopping";
  const paras = toParagraphs(preview, { bySpeaker: false });

  return <main className="page organiser captions-page">
    <header className="page-top compact"><Link href={session ? `/organiser/programme/${session.eventSlug}/sessions/${session.id}` : "/organiser/events"} className="round-btn" aria-label="Back to session"><ChevronLeft /></Link></header>
    <span className="kicker">Live captions</span>
    <h1 className="title-lg">{session.title}</h1>
    <p className="lede">Open this on a laptop connected to the sound desk (or with a microphone near the speakers) and keep it open for the whole session. Members read the captions live under the session.</p>

    <div className="member-form">
      <label className="field"><span>Audio input</span>
        <select value={deviceId} onChange={e => setDeviceId(e.target.value)} disabled={running}>
          <option value="">Default input</option>
          {devices.map((d, i) => <option key={d.deviceId || i} value={d.deviceId}>{d.label || `Input ${i + 1}`}</option>)}
        </select>
      </label>
      <div className="level" aria-label="Input level"><i style={{ width: `${Math.min(100, level * 140)}%` }} /></div>
      <div className="form-actions">
        {running
          ? <button className="btn" disabled={status === "stopping"} onClick={() => run.current?.stop()}>{status === "stopping" ? "Finishing…" : "Stop captions"}</button>
          : <button className="btn primary" onClick={start}>Start captions</button>}
        <span className={`cap-status ${status}`}>{status === "live" ? "● Live" : status === "starting" ? "Starting…" : status === "reconnecting" ? "Reconnecting…" : status === "stopping" ? "Sending the last words…" : status === "error" ? "Stopped" : "Off"}</span>
        <span className="spacer" />
        <button className="btn danger" onClick={clear} disabled={running}>Clear captions</button>
      </div>
      {error && <p className="status-msg error" role="alert">{error}</p>}
      <p className="muted small">Keep this tab in front and the laptop awake. If the connection drops it reconnects by itself.</p>
    </div>

    <section className="section">
      <div className="section-head"><h2>What members see</h2></div>
      <div className="cap-preview" aria-live="polite">
        {paras.length ? paras.slice(-6).map((p, i) => <p key={i} className={p.final ? "" : "interim"}>{plainText(p)}</p>) : <p className="muted">Captions appear here as people speak.</p>}
      </div>
    </section>
  </main>;
}
