"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BrandLogo } from "@/components/auth";
import { ChevronLeft } from "@/components/icons";
import { api } from "@/components/interact";

/** Join an event with its code or QR. New delegates get an account here; nobody needs one beforehand. */
type Info = {
  event: { slug: string; title: string; dateLabel: string; venue: string };
  open: boolean; listOnly: boolean; atDoor: boolean; me: { name: string; staff: boolean; joined: boolean } | null;
};
type Done = { slug: string; checkedIn: boolean; username?: string };

export default function JoinPage() {
  const [code, setCode] = useState("");
  const [door, setDoor] = useState("");
  const [info, setInfo] = useState<Info | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [signIn, setSignIn] = useState(false);
  const [f, setF] = useState({ call: "", name: "", organization: "", password: "" });
  const [show, setShow] = useState(false);

  const look = async (c: string, d: string) => {
    if (!c.trim()) { setError("Enter the event code."); return; }
    setBusy(true); setError("");
    const r = await api<Info>(`/api/join?c=${encodeURIComponent(c)}${d ? `&d=${encodeURIComponent(d)}` : ""}`);
    setBusy(false);
    if (r.ok) setInfo(r.data); else setError(r.data.error ?? "Couldn't check that code.");
  };
  useEffect(() => {
    const q = new URLSearchParams(window.location.search), c = q.get("c") ?? "", d = q.get("d") ?? "";
    setCode(c); setDoor(d);
    if (c) look(c, d).finally(() => setReady(true)); else setReady(true);
  }, []);

  const join = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setBusy(true); setError(""); setSignIn(false);
    const r = await api<Done & { signIn?: boolean }>("/api/join", { method: "POST", body: JSON.stringify({ code, door, ...f }) });
    setBusy(false);
    if (!r.ok) { setError(r.data.error ?? "Couldn't join. Try again."); setSignIn(Boolean(r.data.signIn)); return; }
    setDone(r.data); window.scrollTo(0, 0);
  };
  const signInHref = `/signin?next=${encodeURIComponent(`/join?c=${code}${door ? `&d=${door}` : ""}`)}`;
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF(v => ({ ...v, [k]: e.target.value }));
  const err = error && <p className="status-inline error" role="alert">{error}{signIn && <> <a href={signInHref}>Sign in</a></>}</p>;
  const brand = <div className="signin-brand"><BrandLogo height={52} /></div>;
  if (!ready) return <main className="signin">{brand}<p className="lede">Checking the code…</p></main>;

  // Full page loads below, so a new account's session reaches every part of the app.
  if (done) return <main className="signin">{brand}
    <h1>{done.checkedIn ? "You’re checked in" : "You’re in"}</h1>
    <p className="lede">{done.checkedIn ? `Welcome to ${info?.event.title}.` : `You’ve joined ${info?.event.title}. Check in at the entrance when you arrive.`}</p>
    {done.username && <div className="info-card join-keep"><small className="muted">Next time, sign in with</small><strong>{done.username}</strong><p>and the password you just chose. Save them now.</p></div>}
    <a className="btn primary block" href={`/events/${done.slug}`}>Open the event</a>
  </main>;

  if (!info) return <main className="signin">{brand}
    <h1>Join an event</h1>
    <p className="lede">Enter the code from the organisers, or scan the event’s QR code with your phone’s camera.</p>
    <form className="signin-form" noValidate onSubmit={e => { e.preventDefault(); look(code, ""); }}>
      <label className="field"><span>Event code</span>
        <input className="code-input" value={code} onChange={e => { setCode(e.target.value.toUpperCase()); setDoor(""); }} autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false} maxLength={12} autoFocus /></label>
      {err}
      <button className="btn primary block" disabled={busy}>{busy ? "Checking…" : "Continue"}</button>
    </form>
    <p className="signin-foot"><a href="/">Back to the app</a></p>
  </main>;

  const { event: ev, me } = info;
  return <main className="signin">{brand}
    <span className="kicker">{info.atDoor ? "Check in" : "Join event"}</span>
    <h1>{ev.title}</h1>
    <p className="lede">{[ev.dateLabel, ev.venue].filter(Boolean).join(" · ")}</p>
    {me?.staff ? <p className="signin-foot">You’re signed in as staff. Attendees join with their own account. <Link href={`/organiser/programme/${ev.slug}?tab=attendance`}>Open attendance</Link></p>
      : !info.open && !me?.joined ? <p className="signin-foot">Joining is closed for this event. Ask the organisers.</p>
      : <form className="signin-form" noValidate onSubmit={join}>
        {me ? <p>You’re signed in as <strong>{me.name}</strong>.</p> : <>
          <label className="field"><span>Full name</span><input value={f.name} onChange={set("name")} autoComplete="name" maxLength={120} /></label>
        </>}
        {!me?.joined && <label className="field"><span>Call number{info.listOnly ? "" : " (optional)"}</span>
          <input value={f.call} onChange={set("call")} placeholder="e.g. SCN 012345" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={40} />
          <small className="muted">{me ? "Your Supreme Court enrolment number. Leave empty if it’s already on your account." : "Your Supreme Court enrolment number. You’ll sign in with it next time."}</small></label>}
        {!me && <>
          <label className="field"><span>Firm or organisation (optional)</span><input value={f.organization} onChange={set("organization")} autoComplete="organization" maxLength={160} /></label>
          <label className="field"><span>Choose a password</span>
            <span className="pw-wrap"><input type={show ? "text" : "password"} value={f.password} onChange={set("password")} autoComplete="new-password" maxLength={200} />
              <button type="button" className="pw-toggle" onClick={() => setShow(s => !s)} aria-label={show ? "Hide password" : "Show password"}>{show ? "Hide" : "Show"}</button></span>
            <small className="muted">At least 8 characters.</small></label>
        </>}
        {err}
        <button className="btn primary block" disabled={busy}>{busy ? "One moment…" : info.atDoor ? "Check in" : me?.joined ? "Continue" : "Join event"}</button>
        <small className="muted join-privacy">The organisers will see your name, call number, when you arrive and leave, and what you listen to and which slides you view at this event.</small>
      </form>}
    {!me && info.open && <p className="signin-foot">Already have an account? <a href={signInHref}>Sign in to join</a></p>}
    <p className="signin-foot"><button className="linklike" onClick={() => { setInfo(null); setCode(""); setDoor(""); setError(""); }}><ChevronLeft size={13} /> Use a different code</button></p>
  </main>;
}
