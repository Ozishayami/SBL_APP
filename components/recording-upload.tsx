"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/components/interact";

type Rec = { id: string; sessionId: string | null; title: string | null; status: string; durationSec: number; createdMs: number; audioReady: boolean; transcriptStatus: "none" | "pending" | "ready" | "failed"; transcriptError: string | null; hidden: boolean };
type Phase = { kind: "idle" } | { kind: "uploading"; pct: number; name: string } | { kind: "processing"; name: string } | { kind: "error"; text: string };

const MAX_BYTES = 4 * 1024 ** 3; // well under Mux's limit; a whole day of audio is far smaller
const fmtDur = (s: number) => s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min` : `${Math.max(1, Math.round(s / 60))} min`;
const fmtSize = (b: number) => b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(1)} GB` : `${Math.round(b / 1024 ** 2)} MB`;

/** Where a recording is in the pipeline, in plain words. */
function stage(r: Rec): { text: string; done?: boolean; error?: boolean } {
  if (r.status === "errored") return { text: "Mux couldn't read this file. Try another format (MP3, M4A, WAV or MP4).", error: true };
  if (r.status !== "ready") return { text: "Processing at Mux…" };
  if (!r.audioReady) return { text: "Preparing the audio file for transcription…" };
  if (r.transcriptStatus === "pending") return { text: "Transcribing and separating speakers…" };
  if (r.transcriptStatus === "failed") return { text: r.transcriptError ? `Transcript failed: ${r.transcriptError}` : "Transcript failed.", error: true };
  if (r.transcriptStatus === "ready") return { text: "Transcript ready", done: true };
  return { text: "Waiting to transcribe…" };
}

/**
 * Organiser: upload a recording of a session (audio or video). The file goes
 * straight from this browser to Mux; the server only hands out the upload URL.
 * Then Mux makes the audio file, Deepgram transcribes it with speaker detection,
 * and the organiser names the speakers.
 */
export function RecordingUpload({ sessionId, heading = true }: { sessionId: string; heading?: boolean }) {
  const [recs, setRecs] = useState<Rec[] | null>(null);
  const [mux, setMux] = useState(true);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [busy, setBusy] = useState("");
  const xhr = useRef<XMLHttpRequest | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const r = await api<{ muxConfigured: boolean; recordings: Rec[] }>("/api/admin/recordings");
    if (r.ok) { setMux(r.data.muxConfigured); setRecs(r.data.recordings.filter(x => x.sessionId === sessionId)); }
  }, [sessionId]);

  const working = phase.kind === "uploading" || phase.kind === "processing" || (recs ?? []).some(r => !stage(r).done && !stage(r).error);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const t = setInterval(() => { if (!document.hidden) load(); }, working ? 5000 : 20000);
    return () => clearInterval(t);
  }, [load, working]);

  // Warn before leaving mid-upload.
  useEffect(() => {
    if (phase.kind !== "uploading") return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [phase.kind]);

  const upload = async (file: File) => {
    if (!/^(audio|video)\//.test(file.type) && !/\.(mp3|m4a|aac|wav|ogg|opus|flac|mp4|mov|webm|mkv)$/i.test(file.name)) { setPhase({ kind: "error", text: "Choose an audio or video file." }); return; }
    if (file.size > MAX_BYTES) { setPhase({ kind: "error", text: `That file is ${fmtSize(file.size)}. The limit is ${fmtSize(MAX_BYTES)}.` }); return; }
    setPhase({ kind: "uploading", pct: 0, name: file.name });
    const r = await api<{ uploadId: string; url: string }>("/api/admin/recordings", { method: "POST", body: JSON.stringify({ action: "upload", sessionId }) });
    if (!r.ok) { setPhase({ kind: "error", text: r.data.error ?? "Couldn't start the upload." }); return; }
    const ok = await new Promise<boolean>(resolve => {
      const x = new XMLHttpRequest();
      xhr.current = x;
      x.open("PUT", r.data.url);
      x.upload.onprogress = e => { if (e.lengthComputable) setPhase({ kind: "uploading", pct: Math.round(e.loaded / e.total * 100), name: file.name }); };
      x.onload = () => resolve(x.status >= 200 && x.status < 300);
      x.onerror = () => resolve(false);
      x.onabort = () => resolve(false);
      x.send(file);
    });
    xhr.current = null;
    if (!ok) { setPhase(p => p.kind === "idle" ? p : { kind: "error", text: "The upload stopped. Check the connection and try again." }); return; }
    setPhase({ kind: "processing", name: file.name });
    // Wait for Mux to turn the upload into a recording (usually seconds).
    for (let i = 0; i < 120; i++) {
      await new Promise(res => setTimeout(res, 3000));
      const u = await api<{ status: string; error: string | null; recording: Rec | null }>(`/api/admin/recordings/uploads/${r.data.uploadId}`);
      if (u.ok && u.data.recording) { setPhase({ kind: "idle" }); await load(); return; }
      if (u.ok && ["errored", "cancelled", "timed_out"].includes(u.data.status)) { setPhase({ kind: "error", text: u.data.error ?? "Mux couldn't take this file." }); return; }
    }
    setPhase({ kind: "error", text: "Mux is taking longer than usual. The recording will appear here when it's ready." });
  };

  const cancel = () => { xhr.current?.abort(); setPhase({ kind: "idle" }); };
  const act = async (id: string, body: object, method = "PATCH") => {
    setBusy(id);
    await api(`/api/admin/recordings/${id}`, { method, body: JSON.stringify(body) });
    setBusy(""); load();
  };

  return <section className={heading ? "section rec-upload" : "rec-upload"} id={heading ? "recording" : undefined}>
    {heading && <div className="section-head"><h2>Recording</h2><p>Upload the session&apos;s audio or video. It&apos;s transcribed with the speakers separated; then you name them. Members can replay it once it&apos;s ready.</p></div>}

    {!mux && <p className="warn-note">Mux isn&apos;t set up on the server yet, so uploads can&apos;t start. Add MUX_TOKEN_ID and MUX_TOKEN_SECRET in Vercel and redeploy.</p>}

    {(recs ?? []).map(r => {
      const st = stage(r);
      return <div key={r.id} className="rec-card">
        <div className="rec-body">
          <strong>{r.title || "Session recording"}</strong>
          <span className="row-text">{new Date(r.createdMs).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}{r.status === "ready" && r.durationSec ? ` · ${fmtDur(r.durationSec)}` : ""}{r.hidden ? " · hidden from members" : ""}</span>
          <span className={`rec-stage${st.done ? " done" : st.error ? " error" : ""}`}>{!st.done && !st.error && <i className="spinner" aria-hidden />}{st.text}</span>
        </div>
        <div className="member-actions">
          {st.done && <Link className="chip on" href={`/organiser/sessions/${sessionId}/speakers`}>Name the speakers</Link>}
          {st.done && <Link className="chip" href={`/listen/${r.id}`}>Play</Link>}
          {(r.transcriptStatus === "failed" || st.done) && r.audioReady && <button className="chip" disabled={busy === r.id} onClick={() => act(r.id, { action: "transcribe" }, "POST")}>{busy === r.id ? "Transcribing…" : "Transcribe again"}</button>}
          <button className="chip" disabled={busy === r.id} onClick={() => act(r.id, { hidden: !r.hidden })}>{r.hidden ? "Show to members" : "Hide"}</button>
          <button className="chip danger" disabled={busy === r.id} onClick={() => confirm("Unlink this recording from the session? Members won't see it. (It stays in Organiser → Live audio.)") && act(r.id, { sessionId: null })}>Unlink</button>
        </div>
      </div>;
    })}

    {phase.kind === "uploading" && <div className="rec-progress" role="status">
      <div className="rec-progress-head"><span>Uploading {phase.name}</span><strong>{phase.pct}%</strong></div>
      <div className="bar"><i style={{ width: `${phase.pct}%` }} /></div>
      <p className="muted small">Keep this page open until the upload finishes.</p>
      <button className="chip" onClick={cancel}>Cancel</button>
    </div>}
    {phase.kind === "processing" && <p className="status-msg" role="status"><i className="spinner" aria-hidden /> Uploaded. Mux is receiving {phase.name}…</p>}
    {phase.kind === "error" && <p className="status-msg error" role="alert">{phase.text}</p>}

    {phase.kind !== "uploading" && phase.kind !== "processing" && <>
      <input ref={input} type="file" accept="audio/*,video/*,.mp3,.m4a,.wav,.mp4,.mov" hidden onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) upload(f); }} />
      <button className="btn" disabled={!mux} onClick={() => input.current?.click()}>{recs?.length ? "Upload another recording" : "Upload recording"}</button>
      <p className="muted small">MP3, M4A, WAV, MP4 and most other formats. Large files are fine: they go straight to Mux.</p>
    </>}
  </section>;
}
