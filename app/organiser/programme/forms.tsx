"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { EventMark } from "@/components/ui";
import { useImageCrop } from "@/components/image-crop";
import { postImage } from "@/components/image-upload";
import type { Guest, SblEvent, Session } from "@/lib/data";
import { api } from "@/components/interact";
import { BODIES, bodyOf } from "@/lib/bodies";
import { rangeLabel } from "@/lib/dates";
import { PRACTICE_AREAS } from "@/lib/practice-areas";

export type EventInput = Pick<SblEvent, "title" | "shortTitle" | "kind" | "dateLabel" | "venue" | "description" | "status" | "hue"> & {
  days: { label: string; date: string; iso?: string }[];
  address: string; mapUrl: string; registrationUrl: string; cpdPoints: string; contactEmail: string; contactPhone: string; rooms: string;
  body: string; branch: string;
  banner: string; // stored image id, "" for none
};
export const blankEvent = (): EventInput => ({ title: "", shortTitle: "", kind: "conference", dateLabel: "", venue: "", description: "", status: "upcoming", hue: 226, days: [{ label: "Day 1", date: "", iso: "" }], address: "", mapUrl: "", registrationUrl: "", cpdPoints: "", contactEmail: "", contactPhone: "", rooms: "", banner: "", body: "", branch: "" });
export const eventInputFrom = (e: SblEvent): EventInput => ({
  title: e.title, shortTitle: e.shortTitle, kind: e.kind,
  // An automatic date range is left blank so it follows the days when they change.
  dateLabel: e.dateLabel === rangeLabel(e.days.map(d => d.iso).filter((x): x is string => Boolean(x))) ? "" : e.dateLabel, venue: e.venue, description: e.description, status: e.status, hue: e.hue,
  days: e.days.map(d => ({ label: d.label, date: d.date, iso: d.iso ?? "" })),
  address: e.address ?? "", mapUrl: e.mapUrl ?? "", registrationUrl: e.registrationUrl ?? "", cpdPoints: e.cpdPoints ? String(e.cpdPoints) : "",
  contactEmail: e.contactEmail ?? "", contactPhone: e.contactPhone ?? "", rooms: (e.rooms ?? []).join(", "), banner: e.banner ?? "", body: bodyOf(e).id, branch: e.branch ?? "",
});
/** Body for the API. Day labels like "Mon 6" and the date range are filled in by the server from the dates. */
export const eventPayload = (v: EventInput) => ({
  ...v, cpdPoints: v.cpdPoints ? Number(v.cpdPoints) : 0,
  rooms: v.rooms.split(/[,\n]/).map(r => r.trim()).filter(Boolean),
  days: v.days.map(d => ({ label: d.label, iso: d.iso || undefined, date: d.iso ? "" : d.date })),
  dateLabel: v.dateLabel,
});
/** Event banner: shown wide on the event page; covers and icons use a centred crop of it. */
function BannerPicker({ value, onChange, monogram }: { value: string; onChange: (f: string) => void; monogram: string }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const { crop, cropper } = useImageCrop();
  const pick = async (f: File | undefined) => {
    if (!f) return;
    setErr("");
    try { const b = await crop(f, "banner"); if (b) { setBusy(true); onChange((await postImage<{ f: string }>("/api/admin/photos", b)).f); } }
    catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };
  return <div className="field"><span>Banner <small className="muted">(optional · wide image, about 3:1)</small></span>
    {value ? <div className="banner-preview">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/api/slides/${value}`} alt="Event banner" />
      <EventMark event={{ monogram, banner: value }} size={56} />
    </div> : <p className="muted small">No banner: covers use the SBL navy with the event’s initials.</p>}
    <div className="org-links">
      <button type="button" className="chip" onClick={() => input.current?.click()} disabled={busy}>{busy ? "Uploading…" : value ? "Change banner" : "Upload banner"}</button>
      {value && <button type="button" className="chip" onClick={() => onChange("")} disabled={busy}>Remove</button>}
    </div>
    {err && <p className="status-msg error" role="alert">{err}</p>}
    <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; pick(f); }} />
    {cropper}
  </div>;
}

export function EventForm({ value, onChange }: { value: EventInput; onChange: (v: EventInput) => void }) {
  const latest = useRef(value); // a banner upload can finish while someone is typing
  latest.current = value;
  const set = <K extends keyof EventInput>(k: K, v: EventInput[K]) => onChange({ ...latest.current, [k]: v });
  const setDay = (i: number, patch: Partial<EventInput["days"][number]>) => set("days", value.days.map((d, j) => j === i ? { ...d, ...patch } : d));
  const nextIso = (iso?: string) => { if (!iso) return ""; const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
  return <>
    <fieldset className="form-group"><legend>Basics</legend>
      <label className="field"><span>Event title</span><input value={value.title} onChange={e => set("title", e.target.value)} required maxLength={160} placeholder="e.g. SBL Annual Business Law Conference 2027" /></label>
      <div className="row2">
        <label className="field"><span>Short name</span><input value={value.shortTitle} onChange={e => set("shortTitle", e.target.value)} placeholder="e.g. Annual Conference" maxLength={40} /></label>
        <label className="field"><span>Type</span>
          <select value={value.kind} onChange={e => set("kind", e.target.value as EventInput["kind"])}><option value="conference">Conference</option><option value="webinar">Webinar</option></select>
        </label>
      </div>
      <div className="row2">
        <label className="field"><span>NBA body</span>
          <select value={value.body} onChange={e => set("body", e.target.value)} required><option value="" disabled>Choose…</option>{BODIES.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
        </label>
        {value.body === "branches" && <label className="field"><span>Branch</span><input value={value.branch} onChange={e => set("branch", e.target.value)} required maxLength={40} placeholder="e.g. Lagos" /></label>}
      </div>
      <BannerPicker value={value.banner} onChange={f => set("banner", f)} monogram={(value.shortTitle || value.title).split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]!.toUpperCase()).join("") || "E"} />
      <label className="field"><span>About the event</span><textarea rows={4} value={value.description} onChange={e => set("description", e.target.value)} maxLength={4000} placeholder="Theme, who it's for, what attendees get." /></label>
    </fieldset>

    <fieldset className="form-group"><legend>Dates</legend>
      <div className="day-rows">{value.days.map((d, i) => <div className="day-row" key={i}>
        <input aria-label={`Day ${i + 1} name`} value={d.label} onChange={e => setDay(i, { label: e.target.value })} placeholder={`Day ${i + 1}`} maxLength={20} />
        <input type="date" aria-label={`Day ${i + 1} date`} value={d.iso ?? ""} onChange={e => setDay(i, { iso: e.target.value })} />
      </div>)}</div>
      <div className="form-actions">
        <button type="button" className="chip" onClick={() => set("days", [...value.days, { label: `Day ${value.days.length + 1}`, date: "", iso: nextIso(value.days[value.days.length - 1]?.iso) }])} disabled={value.days.length >= 14}>Add day</button>
        {value.days.length > 1 && <button type="button" className="chip" onClick={() => set("days", value.days.slice(0, -1))}>Remove last day</button>}
      </div>
      <div className="row2">
        <label className="field"><span>Status</span>
          <select value={value.status} onChange={e => set("status", e.target.value as EventInput["status"])}><option value="upcoming">Upcoming</option><option value="live">Happening now</option><option value="ended">Ended</option></select>
        </label>
        <label className="field"><span>Dates shown <small className="muted">(optional)</small></span><input value={value.dateLabel} onChange={e => set("dateLabel", e.target.value)} placeholder="Worked out from the days" maxLength={40} /></label>
      </div>
    </fieldset>

    <fieldset className="form-group"><legend>Venue</legend>
      <label className="field"><span>Venue name</span><input value={value.venue} onChange={e => set("venue", e.target.value)} maxLength={160} placeholder="e.g. Eko Hotel & Suites · or Online" /></label>
      <label className="field"><span>Address</span><input value={value.address} onChange={e => set("address", e.target.value)} maxLength={240} placeholder="e.g. Plot 1415 Adetokunbo Ademola St, Victoria Island, Lagos" /></label>
      <label className="field"><span>Map link</span><input value={value.mapUrl} onChange={e => set("mapUrl", e.target.value)} inputMode="url" maxLength={500} placeholder="Google Maps link" /></label>
      <label className="field"><span>Halls and rooms</span><input value={value.rooms} onChange={e => set("rooms", e.target.value)} maxLength={600} placeholder="e.g. Main hall, Hall B, Boardroom" /><small className="muted">Separate with commas. Offered when you add sessions.</small></label>
    </fieldset>

    <fieldset className="form-group"><legend>Attendance</legend>
      <label className="field"><span>Registration link</span><input value={value.registrationUrl} onChange={e => set("registrationUrl", e.target.value)} inputMode="url" maxLength={500} placeholder="https://…" /></label>
      <div className="row2">
        <label className="field"><span>CPD points</span><input value={value.cpdPoints} onChange={e => set("cpdPoints", e.target.value.replace(/[^\d.]/g, "").slice(0, 5))} inputMode="decimal" placeholder="e.g. 6" /></label>
        <label className="field"><span>Contact phone</span><input type="tel" value={value.contactPhone} onChange={e => set("contactPhone", e.target.value)} maxLength={24} placeholder="+234…" /></label>
      </div>
      <label className="field"><span>Contact email</span><input type="email" value={value.contactEmail} onChange={e => set("contactEmail", e.target.value)} maxLength={160} placeholder="events@…" /></label>
    </fieldset>
  </>;
}

export type SessionInput = Pick<Session, "title" | "topic" | "day" | "start" | "end" | "room" | "track" | "status" | "delivery" | "speakerIds"> & { platform?: Session["platform"]; meetingUrl?: string; speakerRoles: Record<string, string>; description: string; areas: string[] };
export const blankSession = (): SessionInput => ({ title: "", topic: "", description: "", day: 1, start: "09:00", end: "10:00", room: "", track: "Plenary", status: "upcoming", delivery: "native", speakerIds: [], speakerRoles: {}, areas: [] });

type MemberLite = { id: string; name: string; username: string; active: boolean; role?: string; profile?: { title?: string; organization?: string } };

export function SessionForm({ value, onChange, days, rooms = [], guests = [], consoleHref }: { value: SessionInput; onChange: (v: SessionInput) => void; days: SblEvent["days"]; rooms?: string[]; guests?: Guest[]; consoleHref?: string }) {
  const set = <K extends keyof SessionInput>(k: K, v: SessionInput[K]) => onChange({ ...value, [k]: v });
  const [members, setMembers] = useState<MemberLite[]>([]);
  const [pick, setPick] = useState("");
  useEffect(() => { api<{ members: MemberLite[] }>("/api/admin/members").then(r => { if (r.ok) setMembers(r.data.members.filter(m => m.active && m.role !== "organiser")); }); }, []);
  const byId = new Map<string, { name: string }>([...members.map(m => [m.id, m] as const), ...guests.map(g => [g.id, g] as const)]);
  const add = (id: string) => {
    if (!id || value.speakerIds.includes(id)) return;
    onChange({ ...value, speakerIds: [...value.speakerIds, id], speakerRoles: { ...value.speakerRoles, [id]: value.speakerIds.length ? "Panellist" : "Speaker" } });
    setPick("");
  };
  const remove = (id: string) => { const { [id]: _, ...rest } = value.speakerRoles; onChange({ ...value, speakerIds: value.speakerIds.filter(x => x !== id), speakerRoles: rest }); };

  return <>
    <label className="field"><span>Session title</span><input value={value.title} onChange={e => set("title", e.target.value)} required /></label>
    <label className="field"><span>Topic</span><input value={value.topic} onChange={e => set("topic", e.target.value)} placeholder="One line shown under the title" /></label>
    <label className="field"><span>Description <small className="muted">(optional)</small></span><textarea rows={3} value={value.description} onChange={e => set("description", e.target.value)} maxLength={4000} placeholder="What the session covers, for the session page." /></label>
    <div className="field" role="group" aria-label="Areas of law"><span>Areas of law <small className="muted">(up to 4 · members browse by these)</small></span>
      <div className="topic-chips">{PRACTICE_AREAS.map(a => { const on = value.areas.includes(a); return <button key={a} type="button" className={on ? "chip on" : "chip"} aria-pressed={on} disabled={!on && value.areas.length >= 4} onClick={() => set("areas", on ? value.areas.filter(x => x !== a) : [...value.areas, a])}>{a}</button>; })}</div>
    </div>
    <div className="row3">
      <label className="field"><span>Day</span>
        <select value={value.day} onChange={e => set("day", Number(e.target.value))}>{days.map(d => <option key={d.day} value={d.day}>{d.label}{d.date ? ` · ${d.date}` : ""}</option>)}</select>
      </label>
      <label className="field"><span>Starts</span><input type="time" value={value.start} onChange={e => set("start", e.target.value)} required /></label>
      <label className="field"><span>Ends</span><input type="time" value={value.end} onChange={e => set("end", e.target.value)} required /></label>
    </div>
    <div className="row3">
      <label className="field"><span>Format</span>
        <select value={value.track} onChange={e => set("track", e.target.value as SessionInput["track"])}>{["Plenary", "Panel", "Workshop", "Break", "Webinar"].map(t => <option key={t}>{t}</option>)}</select>
      </label>
      <label className="field"><span>Status</span>
        <select value={value.status} onChange={e => set("status", e.target.value as SessionInput["status"])}><option value="upcoming">Upcoming</option><option value="live">Live now</option><option value="ended">Ended</option></select>
      </label>
      <label className="field"><span>Room</span><input value={value.room} onChange={e => set("room", e.target.value)} placeholder="e.g. Hall B" list="event-rooms" /></label>
      <datalist id="event-rooms">{rooms.map(r => <option key={r} value={r} />)}</datalist>
    </div>
    <div className="row2">
      <label className="field"><span>Where</span>
        <select value={value.delivery} onChange={e => set("delivery", e.target.value as SessionInput["delivery"])}><option value="native">In the app</option><option value="external">Zoom / Meet link</option></select>
      </label>
      {value.delivery === "external" && <label className="field"><span>Platform</span>
        <select value={value.platform ?? "zoom"} onChange={e => set("platform", e.target.value as SessionInput["platform"])}><option value="zoom">Zoom</option><option value="meet">Google Meet</option><option value="other">Other</option></select>
      </label>}
    </div>
    {value.delivery === "external" && <label className="field"><span>Meeting link</span><input type="url" value={value.meetingUrl ?? ""} onChange={e => set("meetingUrl", e.target.value)} placeholder="https://…" required /></label>}

    <div className="field"><span>Speakers and panellists</span>
      <ul className="speaker-pick">{value.speakerIds.map(id => <li key={id}>
        <strong>{byId.get(id)?.name ?? "Member"}</strong>
        <input aria-label="Role" value={value.speakerRoles[id] ?? ""} onChange={e => set("speakerRoles", { ...value.speakerRoles, [id]: e.target.value })} placeholder="Role" list="speaker-roles" />
        <button type="button" className="chip danger" onClick={() => remove(id)}>Remove</button>
      </li>)}</ul>
      <datalist id="speaker-roles"><option value="Speaker" /><option value="Keynote speaker" /><option value="Panellist" /><option value="Moderator" /><option value="Workshop lead" /></datalist>
      <select value={pick} onChange={e => add(e.target.value)} aria-label="Add a speaker">
        <option value="">Add a speaker…</option>
        {guests.some(g => !value.speakerIds.includes(g.id)) && <optgroup label="Event speakers">{guests.filter(g => !value.speakerIds.includes(g.id)).map(g => <option key={g.id} value={g.id}>{g.name}{g.organization ? ` · ${g.organization}` : ""}</option>)}</optgroup>}
        <optgroup label="Members">{members.filter(m => !value.speakerIds.includes(m.id)).map(m => <option key={m.id} value={m.id}>{m.name}{m.profile?.organization ? ` · ${m.profile.organization}` : ` (${m.username})`}</option>)}</optgroup>
      </select>
      <small className="muted">Someone without an account? Add them under {consoleHref ? <Link href={consoleHref}>Speakers</Link> : "the event’s Speakers tab"} first. Members can upload and present their own slides; for event speakers, staff upload the slides.</small>
    </div>
  </>;
}
