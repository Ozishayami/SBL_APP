"use client";

import { fmtDuration } from "@/lib/dates";
import { useEffect, useState } from "react";
import { api } from "@/components/interact";
import { events, getSession, sessionsFor } from "@/lib/data";
import { useProgramme } from "@/components/programme";
import { RecordingUpload } from "@/components/recording-upload";

type Stream = { muxConfigured: boolean; liveStreamId: string | null; signing: boolean; status?: "active" | "idle" | "disabled"; streamKey?: string | null; rtmpUrl?: string; audioOnly?: boolean | null };
type OnAir = { sessionId: string | null; since: number };
type Rec = { id: string; sessionId: string | null; title: string | null; status: string; durationSec: number; createdMs: number; audioReady: boolean; transcriptStatus: "none" | "pending" | "ready" | "failed"; transcriptError: string | null; hidden: boolean };

const fmtDur = fmtDuration;
const TX_LABEL = { none: "No transcript yet", pending: "Transcribing…", ready: "Transcript ready", failed: "Transcript failed" };

/** Organiser: set up the Mux live stream, mark which session is on air, manage recordings. */
export default function LivePage() {
  useProgramme(); // re-render when the programme changes
  // Worked out here, not once when the file loads: at that point the sample programme is still in place.
  const nativeSessions = events.flatMap(e => sessionsFor(e.slug).filter(s => s.delivery === "native" && s.track !== "Break").map(s => ({ ...s, ev: e.shortTitle })));
  const [stream, setStream] = useState<Stream | null>(null);
  const [onAir, setOnAir] = useState<OnAir | null>(null);
  const [recs, setRecs] = useState<Rec[] | null>(null);
  const [showKey, setShowKey] = useState(false);
  const [uploadFor, setUploadFor] = useState("");
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState<{ error?: boolean; text: string } | null>(null);

  const load = async () => {
    const [l, r] = await Promise.all([api<{ stream: Stream; onAir: OnAir }>("/api/admin/live"), api<{ recordings: Rec[] }>("/api/admin/recordings")]);
    if (l.ok) { setStream(l.data.stream); setOnAir(l.data.onAir); } else setNote({ error: true, text: l.data.error ?? "Couldn't load the live stream." });
    if (r.ok) setRecs(r.data.recordings);
  };
  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t); }, []);

  const post = async (url: string, body: object, label: string, method = "POST") => {
    setBusy(label); setNote(null);
    const r = await api<{ stream?: Stream; onAir?: OnAir; recordings?: Rec[]; found?: number; recording?: Rec }>(url, { method, body: JSON.stringify(body) });
    setBusy("");
    if (!r.ok) { setNote({ error: true, text: r.data.error ?? "That didn't work." }); return null; }
    if (r.data.stream) setStream(r.data.stream);
    if (r.data.onAir) setOnAir(r.data.onAir);
    if (r.data.recordings) setRecs(r.data.recordings);
    return r.data;
  };

  const copy = (text: string) => navigator.clipboard?.writeText(text).then(() => setNote({ text: "Copied." }), () => {});
  const onAirSession = onAir?.sessionId ? getSession(onAir.sessionId) : null;

  return <main className="page organiser">
    <div className="ops-head"><div><h1>Audio &amp; recordings</h1></div></div>
    <p className="lede">Upload recordings of sessions, or stream live from the venue. Everything is transcribed with the speakers separated.</p>

    <section className="section" id="upload">
      <div className="section-head"><h2>Upload a recording</h2><p>Pick the session it belongs to, then choose the audio or video file.</p></div>
      <label className="field upload-pick"><span>Session</span>
        <select value={uploadFor} onChange={e => setUploadFor(e.target.value)}>
          <option value="">Choose a session…</option>
          {nativeSessions.map(s => <option key={s.id} value={s.id}>{s.ev} · Day {s.day} {s.start} · {s.title}</option>)}
        </select>
      </label>
      {uploadFor && <RecordingUpload key={uploadFor} sessionId={uploadFor} heading={false} />}
    </section>

    <div className="section-head section"><h2>Live stream</h2></div>

    {!stream ? <p className="empty">Loading…</p> : !stream.muxConfigured ? <p className="warn-note">Mux keys aren&apos;t set on the server. Add MUX_TOKEN_ID and MUX_TOKEN_SECRET in Vercel, then redeploy.</p> : !stream.liveStreamId ? (
      <section className="member-form">
        <strong>Set up the live stream</strong>
        <p className="muted small">Creates an audio-only Mux live stream with members-only (signed) playback. Do this once.</p>
        <button className="btn primary" disabled={busy === "setup"} onClick={() => post("/api/admin/live", { action: "setup" }, "setup")}>{busy === "setup" ? "Setting up…" : "Set up live stream"}</button>
      </section>
    ) : <>
      <section className="live-card">
        <div className="live-card-head">
          <span className={`pill ${stream.status === "active" ? "pill-live" : ""}`}>{stream.status === "active" ? <><i className="live-dot" />On air</> : stream.status === "idle" ? "Off air (encoder not sending)" : stream.status}</span>
          {!stream.signing && <span className="role-tag off">Playback not signed</span>}
        </div>
        <label className="field"><span>On air now (recordings are linked to this session)</span>
          <select value={onAir?.sessionId ?? ""} disabled={busy === "onair"} onChange={e => post("/api/admin/live", { action: "onAir", sessionId: e.target.value || null }, "onair")}>
            <option value="">No session selected</option>
            {nativeSessions.map(s => <option key={s.id} value={s.id}>{s.ev} · Day {s.day} {s.start} · {s.title}</option>)}
          </select>
        </label>
        {onAirSession && <p className="muted small">Members see “{onAirSession.title}” as the live session. Change this when the next session starts.</p>}
      </section>

      <section className="section">
        <div className="section-head"><h2>Encoder settings</h2><p>Enter these in OBS, vMix or the venue encoder. Keep the stream key private.</p></div>
        <div className="kv"><span>Server (RTMPS)</span><code>{stream.rtmpUrl}</code><button className="chip" onClick={() => copy(stream.rtmpUrl!)}>Copy</button></div>
        <div className="kv"><span>Stream key</span><code>{showKey ? stream.streamKey : "••••••••••••••••"}</code>
          <span className="member-actions inline">
            <button className="chip" onClick={() => setShowKey(v => !v)}>{showKey ? "Hide" : "Show"}</button>
            <button className="chip" onClick={() => copy(stream.streamKey ?? "")}>Copy</button>
            <button className="chip danger" disabled={busy === "reset"} onClick={() => confirm("Issue a new stream key? The encoder stops until it uses the new key.") && post("/api/admin/live", { action: "resetKey" }, "reset")}>New key</button>
          </span>
        </div>
      </section>
    </>}

    {note && <p className={note.error ? "status-msg error" : "status-msg"} role="status">{note.text}</p>}

    {stream?.muxConfigured && <section className="section">
      <div className="section-head"><h2>Recordings</h2><p>From each broadcast, and files uploaded on a session page. Members see a recording once it&apos;s linked to a session.</p></div>
      <button className="btn small" disabled={busy === "sync"} onClick={async () => { const d = await post("/api/admin/recordings", { action: "sync" }, "sync"); if (d) setNote({ text: `Checked Mux: ${d.found} recording(s).` }); }}>{busy === "sync" ? "Checking…" : "Check Mux for recordings"}</button>
      {recs && !recs.length && <p className="empty">No recordings yet.</p>}
      <ul className="list">{(recs ?? []).map(r => <li key={r.id} className="member-row">
        <span className="row-body">
          <strong>{r.title || (r.sessionId ? getSession(r.sessionId)?.title : null) || "Unlinked recording"}</strong>
          {r.hidden && <span className="role-tag off">Hidden</span>}
          <span className="row-text">{new Date(r.createdMs).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} · {r.status === "ready" ? fmtDur(r.durationSec) : r.status} · {TX_LABEL[r.transcriptStatus]}</span>
          {r.transcriptError && <span className="row-text danger-text">{r.transcriptError}</span>}
        </span>
        <label className="field compact-field"><span>Session</span>
          <select value={r.sessionId ?? ""} onChange={e => post(`/api/admin/recordings/${r.id}`, { sessionId: e.target.value || null }, r.id, "PATCH").then(load)}>
            <option value="">Not linked (members can&apos;t see it)</option>
            {nativeSessions.map(s => <option key={s.id} value={s.id}>{s.ev} · Day {s.day} {s.start} · {s.title}</option>)}
          </select>
        </label>
        <span className="member-actions">
          <button className="chip" disabled={busy === r.id} onClick={() => (r.transcriptStatus !== "pending" || confirm("This is already being transcribed. Start again? Only do this if it has been stuck for more than 10 minutes.")) && post(`/api/admin/recordings/${r.id}`, { action: "transcribe" }, r.id).then(load)}>{busy === r.id ? "Transcribing…" : r.transcriptStatus === "ready" ? "Transcribe again" : r.transcriptStatus === "pending" ? "Restart" : "Transcribe"}</button>
          <button className="chip" onClick={() => { const t = prompt("Recording title (empty = session title)", r.title ?? ""); if (t !== null) post(`/api/admin/recordings/${r.id}`, { title: t }, r.id, "PATCH").then(load); }}>Rename</button>
          <button className="chip" onClick={() => post(`/api/admin/recordings/${r.id}`, { hidden: !r.hidden }, r.id, "PATCH").then(load)}>{r.hidden ? "Show" : "Hide"}</button>
        </span>
      </li>)}</ul>
    </section>}
  </main>;
}
