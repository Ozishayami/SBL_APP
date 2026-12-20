"use client";

import { useEffect, useState } from "react";
import type { SblEvent, Session } from "@/lib/data";
import { api } from "@/components/interact";

export type EventInput = Pick<SblEvent, "title" | "shortTitle" | "kind" | "dateLabel" | "venue" | "description" | "status"> & { days: { label: string; date: string }[] };
export const blankEvent = (): EventInput => ({ title: "", shortTitle: "", kind: "conference", dateLabel: "", venue: "", description: "", status: "upcoming", days: [{ label: "Day 1", date: "" }] });

export function EventForm({ value, onChange }: { value: EventInput; onChange: (v: EventInput) => void }) {
  const set = <K extends keyof EventInput>(k: K, v: EventInput[K]) => onChange({ ...value, [k]: v });
  const setDay = (i: number, k: "label" | "date", v: string) => set("days", value.days.map((d, j) => j === i ? { ...d, [k]: v } : d));
  return <>
    <label className="field"><span>Event title</span><input value={value.title} onChange={e => set("title", e.target.value)} required placeholder="e.g. SBL Annual Business Law Conference 2027" /></label>
    <div className="row2">
      <label className="field"><span>Short name</span><input value={value.shortTitle} onChange={e => set("shortTitle", e.target.value)} placeholder="e.g. Annual Conference" maxLength={40} /></label>
      <label className="field"><span>Type</span>
        <select value={value.kind} onChange={e => set("kind", e.target.value as EventInput["kind"])}><option value="conference">Conference</option><option value="webinar">Webinar</option></select>
      </label>
    </div>
    <div className="row2">
      <label className="field"><span>Dates (as shown)</span><input value={value.dateLabel} onChange={e => set("dateLabel", e.target.value)} placeholder="e.g. 20 – 22 Dec" /></label>
      <label className="field"><span>Status</span>
        <select value={value.status} onChange={e => set("status", e.target.value as EventInput["status"])}><option value="upcoming">Upcoming</option><option value="live">Live now</option><option value="ended">Ended</option></select>
      </label>
    </div>
    <label className="field"><span>Venue</span><input value={value.venue} onChange={e => set("venue", e.target.value)} placeholder="e.g. Eko Hotel, Lagos · or Online" /></label>
    <label className="field"><span>Description</span><textarea rows={3} value={value.description} onChange={e => set("description", e.target.value)} /></label>
    <div className="field"><span>Days</span>
      <div className="day-rows">{value.days.map((d, i) => <div className="row2" key={i}>
        <input aria-label={`Day ${i + 1} label`} value={d.label} onChange={e => setDay(i, "label", e.target.value)} placeholder={`Day ${i + 1}`} />
        <input aria-label={`Day ${i + 1} date`} value={d.date} onChange={e => setDay(i, "date", e.target.value)} placeholder="e.g. Sun 20" />
      </div>)}</div>
      <div className="form-actions">
        <button type="button" className="chip" onClick={() => set("days", [...value.days, { label: `Day ${value.days.length + 1}`, date: "" }])} disabled={value.days.length >= 14}>Add day</button>
        {value.days.length > 1 && <button type="button" className="chip" onClick={() => set("days", value.days.slice(0, -1))}>Remove last day</button>}
      </div>
    </div>
  </>;
}

export type SessionInput = Pick<Session, "title" | "topic" | "day" | "start" | "end" | "room" | "track" | "status" | "delivery" | "speakerIds"> & { platform?: Session["platform"]; meetingUrl?: string; speakerRoles: Record<string, string> };
export const blankSession = (): SessionInput => ({ title: "", topic: "", day: 1, start: "09:00", end: "10:00", room: "", track: "Plenary", status: "upcoming", delivery: "native", speakerIds: [], speakerRoles: {} });

type MemberLite = { id: string; name: string; username: string; active: boolean; profile?: { title?: string; organization?: string } };

export function SessionForm({ value, onChange, days }: { value: SessionInput; onChange: (v: SessionInput) => void; days: SblEvent["days"] }) {
  const set = <K extends keyof SessionInput>(k: K, v: SessionInput[K]) => onChange({ ...value, [k]: v });
  const [members, setMembers] = useState<MemberLite[]>([]);
  const [pick, setPick] = useState("");
  useEffect(() => { api<{ members: MemberLite[] }>("/api/admin/members").then(r => { if (r.ok) setMembers(r.data.members.filter(m => m.active)); }); }, []);
  const byId = new Map(members.map(m => [m.id, m]));
  const add = (id: string) => {
    if (!id || value.speakerIds.includes(id)) return;
    onChange({ ...value, speakerIds: [...value.speakerIds, id], speakerRoles: { ...value.speakerRoles, [id]: value.speakerIds.length ? "Panellist" : "Speaker" } });
    setPick("");
  };
  const remove = (id: string) => { const { [id]: _, ...rest } = value.speakerRoles; onChange({ ...value, speakerIds: value.speakerIds.filter(x => x !== id), speakerRoles: rest }); };

  return <>
    <label className="field"><span>Session title</span><input value={value.title} onChange={e => set("title", e.target.value)} required /></label>
    <label className="field"><span>Topic</span><input value={value.topic} onChange={e => set("topic", e.target.value)} placeholder="One line shown under the title" /></label>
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
      <label className="field"><span>Room</span><input value={value.room} onChange={e => set("room", e.target.value)} placeholder="e.g. Hall B" /></label>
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
        <option value="">Add a member as speaker…</option>
        {members.filter(m => !value.speakerIds.includes(m.id)).map(m => <option key={m.id} value={m.id}>{m.name}{m.profile?.organization ? ` · ${m.profile.organization}` : ` (${m.username})`}</option>)}
      </select>
      <small className="muted">Speakers can upload and present their slides from their own account. Edit their title and bio under Members → Speaker profile.</small>
    </div>
  </>;
}
