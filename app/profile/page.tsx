"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BookmarksList } from "@/components/bookmarks-list";
import { useHighlights } from "@/components/bookmarks";
import { recordings, getEvent, isSampleProgramme, sessions } from "@/lib/data";
import { useProgramme } from "@/components/programme";
import { EventMark, SampleNote, SectionHeader } from "@/components/ui";
import { ChevronRight, LinkedInIcon, QrIcon } from "@/components/icons";
import { signOut, useMe } from "@/components/auth";
import { PhotoPicker } from "@/components/image-upload";

export default function ProfilePage() {
  useProgramme(); // re-render when the programme changes
  const [discoverable, setDiscoverable] = useState(true);
  const [showLinkedIn, setShowLinkedIn] = useState(true);
  const [reminders, setReminders] = useState(true);
  const [tab, setTab] = useState<"profile" | "bookmarks">("profile");
  const { list } = useHighlights();
  const me = useMe();
  const [details, setDetails] = useState<{ title?: string; organization?: string; city?: string; practiceAreas?: string[]; linkedin?: string } | null>(null);
  useEffect(() => {
    fetch("/api/me", { cache: "no-store" }).then(r => r.ok ? r.json() : null).then(d => d && setDetails(d.profile ?? {})).catch(() => null);
  }, []);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("tab") === "bookmarks") setTab("bookmarks");
  }, []);
  const choose = (t: "profile" | "bookmarks") => {
    setTab(t);
    window.history.replaceState(null, "", t === "bookmarks" ? "/profile?tab=bookmarks" : "/profile");
  };

  return <main className="page">
    <header className="page-top"><h1>Profile</h1></header>
    <div className="seg profile-seg" role="tablist" style={{ "--i": tab === "bookmarks" ? 1 : 0 } as React.CSSProperties}>
      <i className="glider" aria-hidden />
      <button role="tab" aria-selected={tab === "profile"} className={tab === "profile" ? "on" : ""} onClick={() => choose("profile")}>Profile</button>
      <button role="tab" aria-selected={tab === "bookmarks"} className={tab === "bookmarks" ? "on" : ""} onClick={() => choose("bookmarks")}>Bookmarks{list.length ? ` · ${list.length}` : ""}</button>
    </div>
    {tab === "bookmarks" ? <BookmarksList /> : <>

    <section className="profile-card">
      {me ? <PhotoPicker key={me.id} name={me.name} photo={me.photo} endpoint="/api/me/photo" size={88} /> : <span className="avatar" style={{ width: 88, height: 88 }} />}
      <h2>{me?.name ?? "\u00a0"}</h2>
      {me && <p className="muted small">@{me.username}{me.role === "organiser" ? " · Organiser" : " · SBL member"}</p>}
      {details && [details.title, details.organization].some(Boolean) && <p>{[details.title, details.organization].filter(Boolean).join(" · ")}</p>}
      {details && (details.city || details.practiceAreas?.length) ? <p className="muted small">{[details.city, ...(details.practiceAreas ?? []).slice(0, 2)].filter(Boolean).join(" · ")}</p> : null}
      <div className="hero-actions">
        {details?.linkedin && <a className="btn" href={details.linkedin} target="_blank" rel="noopener noreferrer"><LinkedInIcon size={16} />LinkedIn</a>}
        <Link className="btn" href="/onboarding?edit=1">Edit profile</Link>
      </div>
    </section>

    {/* Pass, stats, events and privacy switches are a design preview: they aren't connected to anything yet. */}
    {isSampleProgramme && <>
    <section className="badge-card">
      <QrIcon size={40} />
      <div><strong>Conference pass</strong><small>Show at check-in · Annual Conference</small></div>
      <ChevronRight size={18} />
    </section>

    <div className="stats">
      <div><b>3</b><small>Events attended</small></div>
      <div><b>{recordings.length}</b><small>Recordings</small></div>
      <div><b>12</b><small>Connections</small></div>
    </div>

    <section className="section">
      <SectionHeader title="My events" />
      <ul className="list">
        {["annual-conference", "fintech-webinar"].filter(slug => getEvent(slug)).map(slug => {
          const e = getEvent(slug)!;
          return <li key={slug}><Link href={`/events/${slug}`} className="row">
            <EventMark event={e} size={44} />
            <span className="row-body"><strong>{e.title}</strong><span className="row-text">{e.dateLabel} · Checked in</span></span>
            <ChevronRight size={18} className="muted" />
          </Link></li>;
        })}
      </ul>
    </section>

    <section className="section">
      <SectionHeader title="Privacy & networking" />
      <div className="settings">
        <Toggle label="Discoverable to attendees" hint="Other attendees can find your profile" on={discoverable} set={setDiscoverable} />
        <Toggle label="Show LinkedIn link" hint="Let attendees connect with you on LinkedIn" on={showLinkedIn} set={setShowLinkedIn} />
        <Toggle label="Session reminders" hint="Notify me before followed sessions start" on={reminders} set={setReminders} />
      </div>
    </section>
    </>}
    <section className="section">
      <SectionHeader title="Account" />
      <ul className="list">
        {me && sessions.some(s => s.speakerIds.includes(me.id)) && <li><Link href="/present" className="row"><span className="row-body"><strong>My sessions as speaker</strong><span className="row-text">Upload and present your slides</span></span><ChevronRight size={18} /></Link></li>}
        {me?.role === "organiser" && <li><Link href="/organiser" className="row"><span className="row-body"><strong>Organiser dashboard</strong><span className="row-text">Members, Q&amp;A, speakers, quizzes</span></span><ChevronRight size={18} /></Link></li>}
        <li><Link href="/welcome" className="row"><span className="row-body"><strong>App tour</strong><span className="row-text">What you can do in the app</span></span><ChevronRight size={18} /></Link></li>
        <li><button className="row signout-row" onClick={signOut}><span className="row-body"><strong className="danger-text">Sign out</strong></span></button></li>
      </ul>
    </section>
    {isSampleProgramme && <SampleNote>Pass, stats and events are sample content until the SBL member database is connected.</SampleNote>}
    </>}
  </main>;
}

function Toggle({ label, hint, on, set }: { label: string; hint: string; on: boolean; set: (v: boolean) => void }) {
  return <label className="setting">
    <span><strong>{label}</strong><small>{hint}</small></span>
    <input type="checkbox" role="switch" checked={on} onChange={e => set(e.target.checked)} className="switch" />
  </label>;
}
