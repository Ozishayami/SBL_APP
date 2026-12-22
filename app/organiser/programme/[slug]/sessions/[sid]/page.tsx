"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { getEvent, getSession, isSampleProgramme } from "@/lib/data";
import { api } from "@/components/interact";
import { useProgramme } from "@/components/programme";
import { ChevronLeft } from "@/components/icons";
import { RecordingUpload } from "@/components/recording-upload";
import { blankSession, SessionForm, type SessionInput } from "../../../forms";

/** Create (sid = "new") or edit a session. */
export default function EditSession() {
  const { slug, sid } = useParams<{ slug: string; sid: string }>();
  const router = useRouter();
  const { refresh } = useProgramme();
  const isNew = sid === "new";
  const ev = isSampleProgramme ? undefined : getEvent(slug);
  const s = isNew ? undefined : getSession(sid);
  const [v, setV] = useState<SessionInput | null>(isNew ? blankSession() : null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (s && !v) setV({ title: s.title, topic: s.topic, day: s.day, start: s.start, end: s.end, room: s.room, track: s.track, status: s.status, delivery: s.delivery, platform: s.platform, meetingUrl: s.meetingUrl, speakerIds: s.speakerIds, speakerRoles: s.speakerRoles ?? {}, description: s.description ?? "", areas: s.areas ?? [] });
  }, [s, v]);

  if (!ev || (!isNew && !s)) return <main className="page organiser"><p className="empty">Not found.</p><Link className="btn" href="/organiser">Back to dashboard</Link></main>;

  const back = `/organiser/programme/${slug}?tab=programme`;
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError("");
    const r = isNew
      ? await api("/api/admin/sessions", { method: "POST", body: JSON.stringify({ ...v, eventSlug: slug }) })
      : await api(`/api/admin/sessions/${sid}`, { method: "PUT", body: JSON.stringify(v) });
    if (!r.ok) { setBusy(false); setError(r.data.error ?? "Could not save."); return; }
    await refresh();
    router.push(back);
  };
  const remove = async () => {
    if (!confirm(`Delete “${s!.title}” and its slides? This can't be undone.`)) return;
    const r = await api(`/api/admin/sessions/${sid}`, { method: "DELETE" });
    if (!r.ok) { setError(r.data.error ?? "Could not delete."); return; }
    await refresh();
    router.push(back);
  };

  return <main className="page organiser">
    <header className="page-top compact"><Link href={back} className="round-btn" aria-label="Back"><ChevronLeft /></Link></header>
    <span className="kicker">{ev.shortTitle}</span>
    <h1 className="title-lg">{isNew ? "New session" : s!.title}</h1>
    {!isNew && <div className="form-actions" style={{ marginTop: 12 }}>
      <Link className="chip" href={`/present/${sid}`}>Slides</Link>
      <Link className="chip" href={`/organiser/sessions/${sid}/qa`}>Q&amp;A</Link>
      <Link className="chip" href={`/organiser/sessions/${sid}/display`}>Screen</Link>
      <a className="chip" href="#recording">Recording</a>
      <Link className="chip" href={`/organiser/sessions/${sid}/polls`}>Polls</Link>
      <Link className="chip" href={`/organiser/sessions/${sid}/speakers`}>Speaker names</Link>
      {s?.delivery === "native" && <Link className="chip" href={`/organiser/sessions/${sid}/captions`}>Captions</Link>}
    </div>}
    {v && <form className="member-form" onSubmit={save}>
      <SessionForm value={v} onChange={setV} days={ev.days} rooms={ev.rooms} guests={ev.guests} consoleHref={`/organiser/programme/${ev.slug}?tab=speakers`} />
      {error && <p className="status-msg error" role="alert">{error}</p>}
      <div className="form-actions">
        <button className="btn primary" disabled={busy}>{busy ? "Saving…" : isNew ? "Create session" : "Save changes"}</button>
        <span className="spacer" />
        {!isNew && <button type="button" className="btn danger" onClick={remove}>Delete session</button>}
      </div>
    </form>}
    {!isNew && s?.delivery === "native" && <RecordingUpload sessionId={sid} />}
  </main>;
}
