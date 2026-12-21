"use client";


import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BrandLogo, initials, markOnboarded } from "@/components/auth";
import { ChevronLeft } from "@/components/icons";
import { PhotoPicker } from "@/components/image-upload";
import { PRACTICE_AREAS } from "@/lib/practice-areas";

/* Member onboarding: set up your profile after the first sign-in.
   /onboarding?next=/path  → three short steps, then a welcome screen.
   /onboarding?edit=1      → the same fields on one page (Profile → Edit profile). */

type Form = {
  name: string; title: string; organization: string;
  practiceAreas: string[]; yearOfCall: string; city: string;
  email: string; phone: string; linkedin: string; bio: string;
};
const EMPTY: Form = { name: "", title: "", organization: "", practiceAreas: [], yearOfCall: "", city: "", email: "", phone: "", linkedin: "", bio: "" };
const TITLES = ["Partner", "Managing Partner", "Senior Associate", "Associate", "Counsel", "General Counsel", "In-house Counsel", "Company Secretary", "Legal Adviser", "Consultant", "Academic", "Student"];
const CITIES = ["Lagos", "Abuja", "Port Harcourt", "Ibadan", "Kano", "Enugu", "Benin City", "Kaduna", "Abeokuta", "Uyo", "Calabar", "Jos"];
const MAX_AREAS = 8;
const STEPS = ["About you", "Your practice", "Contact"] as const;

const safeNext = (n: string | null) => n && n.startsWith("/") && !n.startsWith("//") && !n.startsWith("/onboarding") ? n : "/";

export default function OnboardingPage() {
  const router = useRouter();
  const [form, setForm] = useState<Form | null>(null);
  const [username, setUsername] = useState("");
  const [photo, setPhoto] = useState<string | undefined>(undefined);
  const [step, setStep] = useState(0); // 0..2 steps, 3 = done
  const [edit, setEdit] = useState(false);
  const [next, setNext] = useState("/");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    setEdit(q.get("edit") === "1");
    setNext(safeNext(q.get("next")));
    fetch("/api/me", { cache: "no-store" }).then(async r => {
      if (r.status === 401) { window.location.href = "/signin"; return; }
      const d = await r.json();
      if (!r.ok) { setError(d.error ?? "Couldn't load your profile."); return; }
      const p = d.profile ?? {};
      // Already set up and not editing: don't make them do it again.
      if (p.completedMs && q.get("edit") !== "1") { if (d.id) markOnboarded(d.id); window.location.replace(safeNext(q.get("next"))); return; }
      setUsername(d.username);
      setPhoto(p.photo ? `/api/slides/${p.photo}` : undefined);
      setForm({
        name: d.name ?? "", title: p.title ?? "", organization: p.organization ?? "",
        practiceAreas: p.practiceAreas ?? [], yearOfCall: p.yearOfCall ? String(p.yearOfCall) : "", city: p.city ?? "",
        email: p.email ?? "", phone: p.phone ?? "", linkedin: p.linkedin ?? "", bio: p.bio ?? "",
      });
    }).catch(() => setError("Couldn't load your profile. Check your connection."));
  }, []);
  useEffect(() => { titleRef.current?.focus({ preventScroll: true }); window.scrollTo(0, 0); }, [step]);

  if (!form) return <main className="page"><p className="empty">{error ?? "Loading…"}</p></main>;
  const set = (patch: Partial<Form>) => setForm({ ...form, ...patch });

  const payload = (fields: (keyof Form)[]) => {
    const profile: Record<string, unknown> = {};
    for (const f of fields) {
      if (f === "name") continue;
      if (f === "yearOfCall") profile.yearOfCall = form.yearOfCall ? Number(form.yearOfCall) : "";
      else profile[f] = typeof form[f] === "string" ? (form[f] as string).trim() : form[f];
    }
    return { ...(fields.includes("name") ? { name: form.name } : {}), profile };
  };
  const save = async (fields: (keyof Form)[], complete: boolean) => {
    setBusy(true); setError(null);
    try {
      const r = await fetch("/api/me", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...payload(fields), complete }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.error ?? "Couldn't save. Try again."); return false; }
      if (complete && d.id) markOnboarded(d.id);
      return true;
    } catch { setError("Couldn't save. Check your connection."); return false; }
    finally { setBusy(false); }
  };

  const yearOk = !form.yearOfCall || (/^\d{4}$/.test(form.yearOfCall) && +form.yearOfCall >= 1950 && +form.yearOfCall <= new Date().getFullYear());
  const stepFields: (keyof Form)[][] = [["name", "title", "organization"], ["practiceAreas", "yearOfCall", "city", "bio"], ["email", "phone", "linkedin"]];
  const submitStep = async (e: React.FormEvent) => {
    e.preventDefault();
    if (step === 1 && !yearOk) { setError(`Year of call: a year between 1950 and ${new Date().getFullYear()}.`); return; }
    if (await save(stepFields[step]!, step === 2)) setStep(step + 1);
  };
  const submitEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!yearOk) { setError(`Year of call: a year between 1950 and ${new Date().getFullYear()}.`); return; }
    if (await save(stepFields.flat(), true)) router.push("/profile");
  };

  const about = <>
    <PhotoPicker key={photo ?? "none"} name={form.name || username} photo={photo} endpoint="/api/me/photo" size={72} />
    <label className="field"><span>Full name</span><input value={form.name} onChange={e => set({ name: e.target.value })} required maxLength={120} autoComplete="name" /></label>
    <label className="field"><span>Title or position</span><input value={form.title} onChange={e => set({ title: e.target.value })} required maxLength={120} list="ob-titles" placeholder="e.g. Senior Associate" autoComplete="organization-title" /></label>
    <datalist id="ob-titles">{TITLES.map(t => <option key={t} value={t} />)}</datalist>
    <label className="field"><span>Firm or organisation</span><input value={form.organization} onChange={e => set({ organization: e.target.value })} required maxLength={160} placeholder="e.g. Adeyemi & Co." autoComplete="organization" /></label>
  </>;
  const practice = <>
    <fieldset className="ob-areas">
      <legend>Practice areas <small>Pick up to {MAX_AREAS}</small></legend>
      <div className="ob-chips">{PRACTICE_AREAS.map(a => {
        const on = form.practiceAreas.includes(a);
        return <button type="button" key={a} className={`ob-chip${on ? " on" : ""}`} aria-pressed={on}
          disabled={!on && form.practiceAreas.length >= MAX_AREAS}
          onClick={() => set({ practiceAreas: on ? form.practiceAreas.filter(x => x !== a) : [...form.practiceAreas, a] })}>{a}</button>;
      })}</div>
    </fieldset>
    <div className="row2">
      <label className="field"><span>Year of call</span><input value={form.yearOfCall} onChange={e => set({ yearOfCall: e.target.value.replace(/\D/g, "").slice(0, 4) })} inputMode="numeric" placeholder="e.g. 2015" aria-invalid={!yearOk || undefined} /></label>
      <label className="field"><span>City</span><input value={form.city} onChange={e => set({ city: e.target.value })} maxLength={80} list="ob-cities" placeholder="e.g. Lagos" autoComplete="address-level2" /></label>
    </div>
    <datalist id="ob-cities">{CITIES.map(c => <option key={c} value={c} />)}</datalist>
    <label className="field"><span>Short bio <small className="muted">(optional)</small></span><textarea value={form.bio} onChange={e => set({ bio: e.target.value })} maxLength={600} rows={3} placeholder="A line or two about your work. Shown if you speak at a session." /></label>
  </>;
  const contact = <>
    <label className="field"><span>Email</span><input type="email" value={form.email} onChange={e => set({ email: e.target.value })} maxLength={160} autoComplete="email" placeholder="you@firm.com" /></label>
    <label className="field"><span>Phone</span><input type="tel" value={form.phone} onChange={e => set({ phone: e.target.value })} maxLength={20} autoComplete="tel" placeholder="+234 800 000 0000" /></label>
    <label className="field"><span>LinkedIn</span><input value={form.linkedin} onChange={e => set({ linkedin: e.target.value })} maxLength={200} inputMode="url" placeholder="linkedin.com/in/your-name" /></label>
    <p className="ob-note">Only SBL organisers see your email and phone. Other members see your name, title, firm and LinkedIn.</p>
  </>;

  // ---- Edit profile: one page
  if (edit) return <main className="page ob">
    <header className="page-top compact"><Link href="/profile" className="round-btn" aria-label="Back"><ChevronLeft /></Link></header>
    <h1 className="title-lg">Edit profile</h1>
    <form className="ob-form" onSubmit={submitEdit}>
      <section className="member-form"><strong>About you</strong>{about}</section>
      <section className="member-form"><strong>Your practice</strong>{practice}</section>
      <section className="member-form"><strong>Contact</strong>{contact}</section>
      {error && <p className="status-msg error" role="alert">{error}</p>}
      <div className="form-actions sticky-save"><button className="btn primary" disabled={busy}>{busy ? "Saving…" : "Save profile"}</button></div>
    </form>
  </main>;

  // ---- Done
  if (step === 3) {
    const first = form.name.trim().split(/\s+/)[0] || form.name;
    return <main className="page ob ob-done">
      <div className="ob-card">
        <span className="avatar ob-avatar" style={{ background: "var(--primary)", color: "var(--primary-ink)" }}>{initials(form.name)}</span>
        <strong>{form.name}</strong>
        <span>{[form.title, form.organization].filter(Boolean).join(" · ")}</span>
        {form.practiceAreas.length > 0 && <small>{form.practiceAreas.slice(0, 3).join(" · ")}{form.practiceAreas.length > 3 ? ` +${form.practiceAreas.length - 3}` : ""}</small>}
      </div>
      <p className="tour-eyebrow">All set</p>
      <h1 className="tour-title" ref={titleRef} tabIndex={-1}>Welcome, {first}</h1>
      <p className="tour-body">Your profile is ready. Take a one-minute tour of what you can do in the app, or go straight in.</p>
      <div className="ob-actions">
        <Link className="btn primary block" href={`/welcome?next=${encodeURIComponent(next)}`}>Take the app tour</Link>
        <Link className="btn block" href={next}>Start exploring</Link>
      </div>
    </main>;
  }

  // ---- Steps
  const heads = [
    { title: "Welcome to the SBL app", body: "Set up your profile so organisers and fellow members know who you are. It takes a minute." },
    { title: "Your practice", body: "Tell us what you work on. This helps us shape the programme and connect you with the right sessions." },
    { title: "How to reach you", body: "Optional, but it lets organisers send you session updates and certificates." },
  ][step]!;
  return <main className="page ob">
    <header className="tour-top">
      {step > 0 ? <button className="round-btn" onClick={() => { setError(null); setStep(step - 1); }} aria-label="Back"><ChevronLeft /></button> : <span className="round-btn ghost" aria-hidden />}
      <span className="tour-dots" aria-hidden>{STEPS.map((s, k) => <i key={s} className={k === step ? "on" : k < step ? "past" : ""} />)}</span>
      <span className="ob-count">{step + 1} of {STEPS.length}</span>
    </header>
    {step === 0 && <div className="ob-logo"><BrandLogo height={40} /></div>}
    <p className="tour-eyebrow">{STEPS[step]}</p>
    <h1 className="tour-title" ref={titleRef} tabIndex={-1}>{heads.title}</h1>
    <p className="tour-body">{heads.body}</p>
    {step === 0 && username && <p className="ob-note">Signed in as @{username}</p>}
    <form className="member-form ob-step" onSubmit={submitStep}>
      {step === 0 ? about : step === 1 ? practice : contact}
      {error && <p className="ob-error" role="alert">{error}</p>}
      <button className="btn primary block" disabled={busy}>{busy ? "Saving…" : step === 2 ? "Finish" : "Continue"}</button>
      {step > 0 && <button type="button" className="ob-skip" disabled={busy} onClick={async () => {
        if (step === 2) { if (await save([], true)) setStep(3); } else setStep(step + 1);
      }}>Skip for now</button>}
    </form>
  </main>;
}
