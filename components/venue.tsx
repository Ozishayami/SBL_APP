"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api } from "./interact";
import { ChevronRight, QrIcon } from "./icons";

/* Checking in at the venue. The phone's position is only compared with the venue; it's never kept. */

type Mine = { joinable: boolean; joined: boolean; here: boolean; since: number | null; locate: boolean; today: boolean };
const KEY = "sbl-venue"; // event this phone checked in to by location: keep confirming while the app is open
const EVERY = 5 * 60_000;
const watched = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
const watch = (slug: string | null) => { try { if (slug) localStorage.setItem(KEY, slug); else localStorage.removeItem(KEY); } catch { /* private mode */ } };

const locate = () => new Promise<GeolocationPosition>((ok, no) => navigator.geolocation ? navigator.geolocation.getCurrentPosition(ok, no, { enableHighAccuracy: true, timeout: 20_000, maximumAge: 30_000 }) : no(new Error("none")));
const report = (slug: string, action: "in" | "ping", p: GeolocationPosition) =>
  api<Mine>(`/api/events/${slug}/attendance`, { method: "POST", body: JSON.stringify({ action, lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }) });

/** Runs app-wide. Confirms every few minutes that a phone checked in by location is still at the venue. */
export function VenueWatch() {
  useEffect(() => {
    let last = 0;
    const check = async () => {
      const slug = watched();
      if (!slug || document.hidden || Date.now() - last < EVERY - 1000) return;
      last = Date.now();
      // Never ask again from here: only if location is still allowed.
      const p = await navigator.permissions?.query({ name: "geolocation" }).catch(() => null);
      if (p && p.state !== "granted") return;
      const at = await locate().catch(() => null);
      if (!at) return;
      const r = await report(slug, "ping", at);
      if ([400, 401, 403, 404].includes(r.status)) watch(null); // event day over, signed out or removed
    };
    check();
    const t = setInterval(check, 60_000);
    document.addEventListener("visibilitychange", check);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", check); };
  }, []);
  return null;
}

/** On the event page: join, check in, or leave. Hidden when the organisers haven't set joining up. */
export function EventAttendance({ slug, over }: { slug: string; over: boolean }) {
  const [me, setMe] = useState<Mine | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const load = useCallback(() => { api<Mine>(`/api/events/${slug}/attendance`).then(r => { if (r.ok) setMe(r.data); }); }, [slug]);
  useEffect(() => { load(); }, [load]);
  if (!me || (!me.joined && (!me.joinable || over)) || (over && !me.here)) return null;

  const checkIn = async () => {
    setBusy(true); setError("");
    try {
      const r = await report(slug, "in", await locate());
      if (r.ok) { setMe(r.data); watch(slug); } else setError(r.data.error ?? "Couldn't check you in.");
    } catch (e) {
      setError((e as GeolocationPositionError).code === 1 ? "Location is turned off for this app. Allow it in your phone's settings, or scan the QR code at the entrance." : "Your phone couldn't find its location. Scan the QR code at the entrance instead.");
    }
    setBusy(false);
  };
  const leave = async () => {
    setBusy(true); setError(""); watch(null);
    const r = await api<Mine>(`/api/events/${slug}/attendance`, { method: "POST", body: JSON.stringify({ action: "out" }) });
    if (r.ok) setMe(r.data); else setError(r.data.error ?? "Couldn't check you out.");
    setBusy(false);
  };

  return <section className="section">
    <div className="info-card venue-card">
      {!me.joined ? <>
        <strong>Attending this event?</strong>
        <p>Join with the code or QR from the organisers.</p>
        <Link className="btn small" href="/join">Join event</Link>
      </> : me.here ? <>
        <strong><i className="here-dot" aria-hidden />You’re checked in</strong>
        <p>Since {new Date(me.since!).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" })}. Tap below when you go, so the organisers know who is in the building.</p>
        <button className="btn small" disabled={busy} onClick={leave}>I’m leaving</button>
      </> : <>
        <strong>You’ve joined this event</strong>
        <p>{me.today ? "Scan the QR code at the entrance to check in." : "Check in at the entrance on the day."}</p>
        {me.today && me.locate && <>
          <button className="btn small" disabled={busy} onClick={checkIn}>{busy ? "Finding you…" : "Check in with my location"}</button>
          <small className="muted">Your location is compared with the venue, now and every few minutes while the app is open. Only your arrival and departure times are saved.</small>
        </>}
      </>}
      {error && <p className="status-inline error" role="alert">{error}</p>}
    </div>
  </section>;
}

/** Entry point on Home. */
export function JoinRow() {
  return <Link href="/join" className="join-row"><QrIcon size={22} /><span><strong>Join an event</strong><small>Have a code from the organisers? Enter it here.</small></span><ChevronRight size={18} /></Link>;
}
