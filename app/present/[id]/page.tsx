"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { getEvent, getSession, type Slide } from "@/lib/data";
import { quizForSession } from "@/lib/interact/sample-quizzes";
import { api } from "@/components/interact";
import { useMe } from "@/components/auth";
import { useProgramme } from "@/components/programme";
import { MODE_LABELS, useDisplay, type DisplayMode } from "@/components/display";
import { SlideImage, uploadPdf, type Progress } from "@/components/slides";
import { ChevronLeft, ChevronRight } from "@/components/icons";

type DeckView = { name: string; live: boolean; updatedMs: number; slides: Slide[] };

/**
 * Speaker console for one session: upload the slides (PDF), then present them
 * from this phone or laptop. Organisers decide when the slides go live for
 * members and the venue screen.
 */
export default function PresentPage() {
  const { id } = useParams<{ id: string }>();
  const me = useMe();
  const { refresh } = useProgramme();
  const session = getSession(id);
  const event = session ? getEvent(session.eventSlug) : undefined;
  const [deck, setDeck] = useState<DeckView | null | undefined>(undefined);
  const [organiser, setOrganiser] = useState(false);
  const [denied, setDenied] = useState("");
  const [progress, setProgress] = useState<Progress | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const { state, set } = useDisplay(deck?.live ? id : undefined, 1500);

  const load = useCallback(async () => {
    const r = await api<{ deck: DeckView | null; organiser: boolean }>(`/api/sessions/${id}/deck`);
    if (r.ok) { setDeck(r.data.deck); setOrganiser(r.data.organiser); }
    else setDenied(r.data.error ?? "You can't present this session.");
  }, [id]);
  useEffect(() => { load(); }, [load]);

  if (!session || !event) return <main className="page"><p className="empty">Unknown session.</p><Link className="btn" href="/present">My sessions</Link></main>;
  if (denied) return <main className="page"><header className="page-top compact"><Link href="/present" className="round-btn" aria-label="Back"><ChevronLeft /></Link></header><p className="empty">{denied}</p></main>;

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setMsg(null);
    if (/\.(pptx?|key)$/i.test(file.name)) { setMsg({ ok: false, text: "Please upload a PDF. In PowerPoint or Keynote choose File → Export (or Save as) → PDF, then upload that file." }); return; }
    if (file.type !== "application/pdf" && !/\.pdf$/i.test(file.name)) { setMsg({ ok: false, text: "Choose a PDF file." }); return; }
    if (deck && !confirm("Replace the current slides with this file?")) return;
    try {
      const pages = await uploadPdf(id, file, setProgress);
      const r = await api<{ deck: DeckView }>(`/api/sessions/${id}/deck`, { method: "PUT", body: JSON.stringify({ name: file.name.replace(/\.pdf$/i, ""), pages }) });
      if (!r.ok) throw new Error(r.data.error ?? "Could not save the slides.");
      setDeck(r.data.deck);
      setMsg({ ok: true, text: `${pages.length} slides uploaded.${r.data.deck.live ? "" : " An organiser will make them live when the session starts."}` });
      if (r.data.deck.live) refresh();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "Upload failed." });
    } finally {
      setProgress(null);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const setLive = async (live: boolean) => {
    const r = await api<{ deck: DeckView }>(`/api/sessions/${id}/deck`, { method: "PATCH", body: JSON.stringify({ live }) });
    if (!r.ok) { setMsg({ ok: false, text: r.data.error ?? "Could not change." }); return; }
    setDeck(r.data.deck);
    if (live) await api(`/api/sessions/${id}/display`, { method: "PUT", body: JSON.stringify({ mode: "slides", slide: 0 }) });
    refresh();
  };

  const remove = async () => {
    if (!confirm("Remove these slides? Members and the screen will stop showing them.")) return;
    const r = await api(`/api/sessions/${id}/deck`, { method: "DELETE" });
    if (r.ok) { setDeck(null); refresh(); }
  };

  const slides = deck?.slides ?? [];
  const cur = Math.min(state?.slide ?? 0, Math.max(0, slides.length - 1));
  const mode = state?.mode ?? "slides";
  const quiz = quizForSession(session.id);
  const busy = Boolean(progress);

  return <main className="page present">
    <header className="page-top compact"><Link href="/present" className="round-btn" aria-label="Back"><ChevronLeft /></Link></header>
    <span className="kicker">{event.shortTitle} · {session.start}–{session.end}</span>
    <h1 className="title-lg">{session.title}</h1>

    {deck === undefined ? <p className="empty">Loading…</p> : <>
      {deck && <div className={`live-state${deck.live ? " on" : ""}`}>
        <span><strong>{deck.live ? "Slides are live" : "Not live yet"}</strong>{deck.live ? "Members and the venue screen see these slides." : organiser ? "Only speakers and organisers can see them." : "An organiser will make them live when the session starts."}</span>
        {organiser && <button className={`btn${deck.live ? "" : " primary"}`} onClick={() => setLive(!deck.live)}>{deck.live ? "Take offline" : "Go live"}</button>}
      </div>}

      {deck?.live && slides.length > 0 && <section className="section">
        <div className="section-head"><h2>Presenting</h2><p>Your phone is the clicker. Everyone following sees the same slide.</p></div>
        <div className="present-stage">
          <SlideImage slide={slides[cur]} />
          <span className="present-num">{cur + 1} / {slides.length}</span>
        </div>
        <div className="present-nav">
          <button className="present-btn" aria-label="Previous slide" disabled={!state || cur === 0} onClick={() => set({ mode: "slides", slide: cur - 1 })}><ChevronLeft size={28} /></button>
          <button className="present-btn primary" aria-label="Next slide" disabled={!state || cur >= slides.length - 1} onClick={() => set({ mode: "slides", slide: cur + 1 })}><ChevronRight size={28} /></button>
        </div>
        {slides[cur + 1] && <p className="muted small">Next: slide {cur + 2}</p>}
        <div className="remote-modes compact">
          {(["slides", "qa", "quiz", "blank"] as DisplayMode[]).map(m => <button key={m} className={mode === m ? "on" : ""} aria-pressed={mode === m} disabled={!state || (m === "quiz" && !quiz)} onClick={() => set({ mode: m })}>{MODE_LABELS[m]}</button>)}
        </div>
        <p className="muted small">Venue screen shows: {MODE_LABELS[mode]}.{organiser && <> <Link href={`/display/${id}`} target="_blank">Open the screen</Link></>}</p>
      </section>}

      <section className="section">
        <div className="section-head"><h2>{deck ? "Your slides" : "Upload your slides"}</h2><p>PDF up to 200 pages. From PowerPoint or Keynote, export as PDF first.</p></div>
        <input ref={fileRef} type="file" accept="application/pdf,.pdf,.ppt,.pptx,.key" hidden onChange={e => onFile(e.target.files?.[0])} />
        <div className="form-actions">
          <button className="btn primary" disabled={busy} onClick={() => fileRef.current?.click()}>{deck ? "Replace with a new PDF" : "Choose PDF"}</button>
          {deck && !busy && <button className="btn danger" onClick={remove}>Remove</button>}
        </div>
        {progress && <div className="upload-progress" role="status">
          <span>{progress.stage === "reading" ? "Reading the file…" : progress.stage === "saving" ? "Saving…" : `Uploading slide ${Math.min(progress.done + 1, progress.total)} of ${progress.total}`}</span>
          <i style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 5}%` }} />
        </div>}
        {msg && <p className={`status-msg${msg.ok ? "" : " error"}`} role="status">{msg.text}</p>}
        {deck && <ol className="thumbs">{slides.map((s, i) => <li key={s.id} className={deck.live && i === cur ? "on" : ""}>
          <button disabled={!deck.live || !state} onClick={() => set({ mode: "slides", slide: i })} aria-label={`Show slide ${i + 1}`}><SlideImage slide={s} /></button>
          <span>{i + 1}</span>
        </li>)}</ol>}
      </section>
    </>}
    {me && me.role !== "organiser" && !session.speakerIds.includes(me.id) && <p className="muted small">You aren&apos;t listed as a speaker on this session.</p>}
  </main>;
}
