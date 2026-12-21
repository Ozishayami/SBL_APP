"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { fmtTime, getEvent, getSession, isSampleProgramme, sampleSegments, speakers, speakersFor } from "@/lib/data";
import { detectedSpeakers, type Assignment, type SpeakerLabels } from "@/lib/transcript/labels";
import { displayFor, useLabelledSegments, useSpeakerLabels } from "@/components/speaker-labels";
import { Avatar } from "@/components/ui";
import { ChevronLeft } from "@/components/icons";
import { realRecordings, resolveTrack, usePlayer } from "@/components/player";
import { useTrackTranscript } from "@/components/transcript-source";
import { useProgramme } from "@/components/programme";
import { GuestForm } from "@/components/guest-form";

/**
 * Organiser: name detected voices and fix individual segments.
 * Uses the sample transcript until the live Deepgram worker feeds real segments.
 */
export default function SpeakerLabelsPage() {
  const { id } = useParams<{ id: string }>();
  const session = getSession(id);
  const { labels: remote, setLabels: setRemote, persistent } = useSpeakerLabels(id);
  const [draft, setDraft] = useState<SpeakerLabels | null>(null);
  const [status, setStatus] = useState<{ kind: "idle" | "saving" | "saved" | "error"; msg?: string }>({ kind: "idle" });
  const [adding, setAdding] = useState<string | null>(null);
  const [fixing, setFixing] = useState<string | null>(null); // passage whose picker is open
  const { refresh } = useProgramme();

  const labels = draft ?? remote;
  const dirty = draft !== null;

  // Latest real recording of this session, else the sample transcript.
  const { catalogueVersion } = usePlayer();
  const realRec = useMemo(() => realRecordings().find(r => r.sessionId === id), [id, catalogueVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  const source = useTrackTranscript(realRec ? resolveTrack(realRec.id) : null);
  const raw = realRec ? source.segments : sampleSegments;
  const detected = useMemo(() => detectedSpeakers(raw), [raw]);
  const labelled = useLabelledSegments(raw, labels);
  // Consecutive passages by the same person read as one block of paragraphs.
  const blocks = useMemo(() => labelled.segments.reduce<{ speaker: number | null; segs: typeof labelled.segments }[]>((out, seg) => {
    const last = out[out.length - 1];
    if (last && last.speaker === seg.speaker) last.segs.push(seg); else out.push({ speaker: seg.speaker, segs: [seg] });
    return out;
  }, []), [labelled.segments]);

  if (!session) return <main className="page"><p className="empty">Unknown session.</p></main>;
  const event = getEvent(session.eventSlug)!;
  const sessionPeople = speakersFor(session);
  const eventGuests = speakers.filter(s => s.guest && event.guests?.some(g => g.id === s.id) && !session.speakerIds.includes(s.id));
  const others = [...eventGuests, ...speakers.filter(s => !s.guest && !session.speakerIds.includes(s.id))];
  const canAdd = !isSampleProgramme;

  const edit = (fn: (l: SpeakerLabels) => void) => {
    const next = structuredClone(labels);
    fn(next);
    setDraft(next);
    setStatus({ kind: "idle" });
  };
  const setSpeaker = (index: number | null, a: Assignment | null) => edit(l => { const k = String(index); if (a) l.speakers[k] = a; else delete l.speakers[k]; });
  const setSegment = (segId: string, a: Assignment | null) => edit(l => { if (a) l.segments[segId] = a; else delete l.segments[segId]; });
  const addForm = (key: string, assign: (a: Assignment) => void) => adding === key && <GuestForm compact slug={event.slug} sessionId={session.id}
    onCancel={() => setAdding(null)}
    onSaved={async g => { await refresh(true); assign({ presenterId: g.id }); setAdding(null); }} />;

  const save = async () => {
    setStatus({ kind: "saving" });
    const res = await fetch(`/api/sessions/${id}/speakers`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ speakers: labels.speakers, segments: labels.segments }),
    }).catch(() => null);
    if (!res) return setStatus({ kind: "error", msg: "Network error. Try again." });
    if (res.status === 401) return setStatus({ kind: "error", msg: "Organisers only. Sign in with an organiser account." });
    if (!res.ok) return setStatus({ kind: "error", msg: `Could not save (${res.status}).` });
    const saved = await res.json().catch(() => null) as { labels?: SpeakerLabels } | null;
    setRemote(saved?.labels ?? labels);
    setDraft(null);
    setStatus({ kind: "saved", msg: "Saved. Attendees see the names within about 10 seconds." });
  };

  return <main className="page organiser">
    <header className="page-top compact">
      <Link href={session ? `/organiser/programme/${session.eventSlug}/sessions/${session.id}` : "/organiser/events"} className="round-btn" aria-label="Back to session"><ChevronLeft /></Link>
    </header>
    <span className="kicker">{event.shortTitle} · {session.start}</span>
    <h1 className="title-lg">Speakers</h1>
    <p className="lede">{session.title}</p>

    {!persistent && <p className="warn-note">Labels are kept in server memory only and reset when the app redeploys. Set the Appwrite keys to keep them.</p>}

    <section className="section">
      <div className="section-head"><h2>Detected voices</h2><p>The transcript tells voices apart but not who they are. Pick a speaker, type a name, or add someone new to this event.</p></div>
      <ul className="voice-list">
        {detected.map(d => {
          const current = d.index === null ? undefined : labels.speakers[String(d.index)];
          return <li key={String(d.index)} className="voice">
            <div className="voice-head">
              <strong>{d.index === null ? "Unknown" : `Voice ${d.index + 1}`}</strong>
              <small>first at {fmtTime(d.first)} · {d.words} words</small>
            </div>
            <p className="voice-quote">“{d.quote}…”</p>
            <AssignmentPicker value={current} onChange={a => setSpeaker(d.index, a)} sessionPeople={sessionPeople} others={others}
              onAdd={canAdd ? () => setAdding(`v:${d.index}`) : undefined} />
            {addForm(`v:${d.index}`, a => setSpeaker(d.index, a))}
          </li>;
        })}
      </ul>
    </section>

    <section className="section">
      <div className="section-head"><h2>Transcript</h2><p>Grouped by speaker. If one passage has the wrong voice, use “Wrong speaker?” under it.</p></div>
      <ol className="fix-list">
        {blocks.map(b => {
          const who = displayFor(labelled.who(b.speaker));
          return <li key={b.segs[0].id} className="fix">
            <div className="fix-head">
              <Avatar speaker={who} size={24} />
              <strong>{who.name}</strong>
              {!who.confirmed && <span className="unconfirmed">unconfirmed</span>}
              <time>{fmtTime(b.segs[0].start)}</time>
            </div>
            {b.segs.map(seg => {
              const override = labels.segments[seg.id];
              const open = override || fixing === seg.id || adding === `s:${seg.id}`;
              return <div key={seg.id} className={override ? "fix-para overridden" : "fix-para"}>
                <p>{seg.words.map(w => w.text).join(" ")}</p>
                {open ? <>
                  <AssignmentPicker compact value={override} onChange={a => { setSegment(seg.id, a); if (!a) setFixing(null); }} sessionPeople={sessionPeople} others={others} emptyLabel="Use voice name"
                    onAdd={canAdd ? () => setAdding(`s:${seg.id}`) : undefined} />
                  {addForm(`s:${seg.id}`, a => setSegment(seg.id, a))}
                </> : <button type="button" className="fix-link" onClick={() => setFixing(seg.id)}>Wrong speaker?</button>}
              </div>;
            })}
          </li>;
        })}
      </ol>
    </section>

    <div className="save-bar">
      <button className="btn primary" onClick={save} disabled={!dirty || status.kind === "saving"}>{status.kind === "saving" ? "Saving…" : "Save"}</button>
      {dirty && <button className="btn" onClick={() => { setDraft(null); setStatus({ kind: "idle" }); }}>Undo</button>}
    </div>
    {status.msg && <p className={status.kind === "error" ? "status-msg error" : "status-msg"} role="status">{status.msg}</p>}
  </main>;
}

function AssignmentPicker({ value, onChange, onAdd, sessionPeople, others, compact, emptyLabel = "Not named" }: {
  onAdd?: () => void;
  value: Assignment | undefined;
  onChange: (a: Assignment | null) => void;
  sessionPeople: { id: string; name: string }[];
  others: { id: string; name: string; guest?: boolean }[];
  compact?: boolean;
  emptyLabel?: string;
}) {
  const selected = value?.presenterId ? `p:${value.presenterId}` : value?.name !== undefined ? "custom" : "";
  const [custom, setCustom] = useState(value?.name ?? "");
  useEffect(() => { setCustom(value?.name ?? ""); }, [value?.name]);
  return <div className={compact ? "picker compact" : "picker"}>
    <select value={selected} aria-label="Who is speaking" onChange={e => {
      const v = e.target.value;
      if (!v) onChange(null);
      else if (v === "new") onAdd?.();
      else if (v === "custom") onChange({ name: custom || "Audience member" });
      else onChange({ presenterId: v.slice(2) });
    }}>
      <option value="">{emptyLabel}</option>
      {sessionPeople.length > 0 && <optgroup label="This session">{sessionPeople.map(s => <option key={s.id} value={`p:${s.id}`}>{s.name}</option>)}</optgroup>}
      {others.length > 0 && <optgroup label="Other speakers">{others.map(s => <option key={s.id} value={`p:${s.id}`}>{s.name}</option>)}</optgroup>}
      {onAdd && <option value="new">Add a new speaker (photo, title, bio)…</option>}
      <option value="custom">Just type a name…</option>
    </select>
    {selected === "custom" && <input value={custom} maxLength={80} placeholder="e.g. Audience member" aria-label="Speaker name"
      onChange={e => setCustom(e.target.value)} onBlur={() => onChange({ name: custom.trim() || "Audience member" })} />}
  </div>;
}
