"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { SblEvent } from "@/lib/data";
import { toCsv, type Geo, type PersonRow, type Report } from "@/lib/attendance";
import { saveFile, shareLink } from "@/lib/native";
import { api, usePoll } from "@/components/interact";
import { Qr } from "@/components/qr";

type Settings = { code: string; open: boolean; listOnly: boolean; geo: Geo | null; delegates: number };
type Data = { settings: Settings | null; report: Report };
type Msg = { ok: boolean; text: string } | null;
const clock = (ms: number) => new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" });
const FILTERS = [["all", "Everyone"], ["in", "In the building"], ["out", "Never checked in"]] as const;

/** Who joined, who is here now, and how the sessions were used. */
export function AttendanceTab({ ev }: { ev: SblEvent }) {
  const url = `/api/admin/events/${ev.slug}/attendance`;
  const { data, error, setData } = usePoll<Data>(url, 20_000);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  if (!data) return <p className="empty">{error?.msg ?? "Loading…"}</p>;

  const save = async (body: object, done: string) => {
    setBusy(true); setMsg(null);
    const r = await api<{ settings: Settings; skipped?: number }>(url, { method: "PUT", body: JSON.stringify(body) });
    setBusy(false);
    if (!r.ok) { setMsg({ ok: false, text: r.data.error ?? "Couldn't save." }); return false; }
    setData(d => d && { ...d, settings: r.data.settings });
    setMsg({ ok: true, text: done + (r.data.skipped ? ` ${r.data.skipped} ${r.data.skipped === 1 ? "line" : "lines"} skipped: no name or call number.` : "") });
    return true;
  };
  const move = async (p: PersonRow) => {
    setBusy(true); setMsg(null);
    const r = await api<{ report: Report }>(url, { method: "POST", body: JSON.stringify({ member: p.id, action: p.present ? "out" : "in" }) });
    setBusy(false);
    if (r.ok) setData(d => d && { ...d, report: r.data.report }); else setMsg({ ok: false, text: r.data.error ?? "Couldn't save." });
  };
  const { settings: s, report: r } = data, t = r.totals;
  const status = msg && <p className={`status-msg${msg.ok ? "" : " error"}`} role="status">{msg.text}</p>;

  if (!s) return <section className="info-card">
    <strong>Let people join this event</strong>
    <p>You get a code and QR to share. Delegates join with it, check in at the entrance, and appear here with their arrival and departure times.</p>
    <button className="btn primary" disabled={busy} onClick={() => save({}, "Joining is on.")}>Set up joining</button>
    {status}
  </section>;

  return <>
    {status}
    {error && <p className="status-msg error" role="alert">Not updating: {error.msg}</p>}
    <div className="stat-grid att-stats">
      <div className="lead"><b>{t.present}</b><small>In the building now</small></div>
      <div><b>{t.checkedInToday}</b><small>Checked in today</small></div>
      <div><b>{t.joined}</b><small>Joined</small></div>
      <div><b>{t.listening}</b><small>Listening live now</small></div>
      <div><b>{t.online}</b><small>Streamed online</small></div>
      <div><b>{t.slides}</b><small>Viewed slides</small></div>
      <div><b>{t.live}</b><small>Listened live</small></div>
      <div><b>{t.replays}</b><small>Played recordings</small></div>
      <div><b>{t.attended}</b><small>Checked in, all days</small></div>
    </div>
    <p className="hint">Each number counts different people. “Streamed online” means they listened live without being checked in at the venue.</p>

    <Joining ev={ev} s={s} busy={busy} save={save} />
    <People ev={ev} r={r} busy={busy} move={move} />

    {r.sessions.length > 0 && <section className="section">
      <div className="section-head"><h2>By session</h2></div>
      <div className="table-scroll"><table className="ops-table">
        <thead><tr><th>Session</th><th className="num">Now</th><th className="num">Live</th><th className="num">Online</th><th className="num">Avg min</th><th className="num">Slides</th><th className="num">Replays</th><th className="num">Questions</th><th className="num">Voted</th></tr></thead>
        <tbody>{r.sessions.map(x => <tr key={x.id}><td>{x.title}</td><td className="num">{x.now}</td><td className="num">{x.live}</td><td className="num">{x.online}</td><td className="num">{x.liveMinutes}</td><td className="num">{x.slides}</td><td className="num">{x.replays}</td><td className="num">{x.questions}</td><td className="num">{x.voters}</td></tr>)}</tbody>
      </table></div>
    </section>}
  </>;
}

function Joining({ ev, s, busy, save }: { ev: SblEvent; s: Settings; busy: boolean; save: (b: object, done: string) => Promise<boolean> }) {
  const [origin, setOrigin] = useState("");
  const [list, setList] = useState("");
  const [at, setAt] = useState(s.geo ? `${s.geo.lat}, ${s.geo.lng}` : "");
  const [radius, setRadius] = useState(String(s.geo?.radius ?? 200));
  const [finding, setFinding] = useState(false);
  const [geoErr, setGeoErr] = useState("");
  useEffect(() => { setOrigin(window.location.origin); }, []);
  const link = `${origin}/join?c=${s.code}`;
  const here = () => {
    setFinding(true); setGeoErr("");
    if (!navigator.geolocation) { setFinding(false); setGeoErr("This device can't share a location."); return; }
    navigator.geolocation.getCurrentPosition(p => { setFinding(false); setAt(`${p.coords.latitude.toFixed(5)}, ${p.coords.longitude.toFixed(5)}`); if (p.coords.accuracy > 100) setGeoErr(`This device is only sure to within ${Math.round(p.coords.accuracy)} m. Check the point on a map.`); },
      () => { setFinding(false); setGeoErr("Couldn't get this device's location. Paste the coordinates from Google Maps instead."); }, { enableHighAccuracy: true, timeout: 20_000 });
  };
  const saveGeo = () => {
    const m = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec(at);
    if (!m) { setGeoErr("Use latitude, longitude, e.g. 6.4281, 3.4219."); return; }
    setGeoErr(""); save({ geo: { lat: Number(m[1]), lng: Number(m[2]), radius: Number(radius) } }, "Venue location saved.");
  };
  return <section className="section">
    <div className="section-head"><h2>Joining</h2><small>{s.open ? "Open" : "Closed"}</small></div>
    {ev.published === false && <p className="notice">This event is a draft. The code works once you publish it.</p>}
    <div className="info-card join-card">
      {origin && <Qr value={link} size={148} label="QR code to join" />}
      <div>
        <small className="muted">Event code</small>
        <strong className="join-code">{s.code}</strong>
        <div className="join-actions">
          <button className="btn small" onClick={() => shareLink(`Join ${ev.title}`, link)}>Share link</button>
          <Link className="btn small" href={`/organiser/programme/${ev.slug}/door`}>Entrance screen</Link>
          <button className="btn small" disabled={busy} onClick={() => save({ open: !s.open }, s.open ? "Joining is closed. People who joined can still check in." : "Joining is open.")}>{s.open ? "Close joining" : "Open joining"}</button>
          <button className="btn small" disabled={busy} onClick={() => { if (window.confirm("Make a new code? The old code and any printed QR stop working.")) save({ newCode: true }, "New code made."); }}>New code</button>
        </div>
        <p>This QR lets people join before the day. To check in, they scan the changing QR on the entrance screen.</p>
      </div>
    </div>
    <details className="att-more"><summary>Delegate list <small>{s.delegates ? `${s.delegates} people` : "None"}</small></summary>
      <div className="member-form">
        <label className="field"><span>One person per line: name, call number</span>
          <textarea rows={5} value={list} onChange={e => setList(e.target.value)} placeholder={"Ada Obi, SCN 012345\nMusa Bello, SCN 067890"} /></label>
        <label className="btn small file-btn">Choose a CSV file<input type="file" accept=".csv,.txt,text/csv,text/plain" onChange={async e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) setList(await f.text()); }} /></label>
        <button className="btn" disabled={busy || !list.trim()} onClick={async () => { if (await save({ delegates: list }, "Delegate list saved.")) setList(""); }}>{s.delegates ? "Replace the list" : "Save the list"}</button>
        {s.delegates > 0 && <>
          <label className="check"><input type="checkbox" checked={s.listOnly} disabled={busy} onChange={e => save({ listOnly: e.target.checked }, e.target.checked ? "Only people on the list can join." : "Anyone with the code can join.")} /> Only people on this list can join</label>
          <button className="btn small" disabled={busy} onClick={() => { if (window.confirm("Remove the delegate list?")) save({ delegates: "" }, "Delegate list removed."); }}>Remove the list</button>
        </>}
      </div>
    </details>
    <details className="att-more"><summary>Venue location <small>{s.geo ? `Within ${s.geo.radius} m` : "Off"}</small></summary>
      <div className="member-form">
        <p className="hint">Lets people check in from their phone when they’re at the venue, and checks them out if they leave with the app open. Phones can be 20–100 m out indoors, so the entrance QR is the more reliable record.</p>
        <label className="field"><span>Latitude, longitude</span><input value={at} onChange={e => setAt(e.target.value)} placeholder="6.4281, 3.4219" /></label>
        <label className="field"><span>Counts as at the venue within</span><select value={radius} onChange={e => setRadius(e.target.value)}>{[...new Set(["100", "200", "300", "500", "1000", radius])].map(x => <option key={x} value={x}>{x} metres</option>)}</select></label>
        {geoErr && <p className="status-inline error" role="alert">{geoErr}</p>}
        <div className="join-actions"><button className="btn small" disabled={finding} onClick={here}>{finding ? "Finding…" : "Use where I am now"}</button>
          <button className="btn small primary" disabled={busy || !at.trim()} onClick={saveGeo}>Save location</button>
          {s.geo && <button className="btn small" disabled={busy} onClick={() => { setAt(""); save({ geo: null }, "Location check-in is off."); }}>Turn off</button>}</div>
      </div>
    </details>
  </section>;
}

const SHOWN = 100;
function People({ ev, r, busy, move }: { ev: SblEvent; r: Report; busy: boolean; move: (p: PersonRow) => void }) {
  const [q, setQ] = useState("");
  const [f, setF] = useState<typeof FILTERS[number][0]>("all");
  const [all, setAll] = useState(false);
  const needle = q.trim().toLowerCase(), digits = needle.replace(/[^a-z0-9]/g, "");
  const found = r.people.filter(p => (f === "all" || (f === "in" ? p.present : !p.days.length)) && (!needle || p.name.toLowerCase().includes(needle) || Boolean(digits && p.call?.toLowerCase().includes(digits))));
  return <section className="section">
    <div className="section-head"><h2>People</h2>{r.people.length > 0 && <button className="chip" onClick={() => saveFile(`${ev.slug}-attendance.csv`, toCsv(r.people), "text/csv")}>Download record</button>}</div>
    {!r.people.length ? <p className="empty">Nobody has joined yet. Share the code to get started.</p> : <>
      <div className="att-find"><input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Name or call number" aria-label="Find a person" />
        <div className="chips">{FILTERS.map(([id, label]) => <button key={id} className={f === id ? "chip on" : "chip"} aria-pressed={f === id} onClick={() => setF(id)}>{label}</button>)}</div></div>
      <ul className="att-list">{found.slice(0, all ? undefined : SHOWN).map(p => {
        const d = p.days.at(-1);
        return <li key={p.id}>
          <div><strong>{p.present && <i className="here-dot" role="img" aria-label="In the building" />}{p.name}</strong>
            <small>{[p.call ?? "No call number", p.listed ? "on the list" : ""].filter(Boolean).join(" · ")}</small>
            <small>{d ? `${new Date(d.day + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short" })}: ${clock(d.first)}${p.present ? " to now" : d.open ? ", didn’t check out" : ` to ${clock(d.last)}`}` : "Never checked in"}{p.days.length > 1 ? ` · ${p.days.length} days` : ""}{p.liveMin ? ` · ${p.liveMin} min live` : ""}{p.slides ? ` · ${p.slides} slides` : ""}</small></div>
          <button className="btn small" disabled={busy} onClick={() => move(p)}>{p.present ? "Check out" : "Check in"}</button>
        </li>;
      })}</ul>
      {!found.length && <p className="empty">Nobody matches.</p>}
      {!all && found.length > SHOWN && <button className="btn block" onClick={() => setAll(true)}>Show all {found.length}</button>}
    </>}
  </section>;
}
