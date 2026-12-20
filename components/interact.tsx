"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const DEVICE_KEY = "sbl-device-id";
export const TOKEN_KEY = "sbl-organiser-token";

/** Anonymous id for this browser: lets people vote once and see their own questions. Not an account. */
export function getDeviceId(): string {
  let id = localStorage.getItem(DEVICE_KEY);
  if (!id || !/^[a-z0-9-]{16,64}$/i.test(id)) {
    id = crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, "0")).join("");
    localStorage.setItem(DEVICE_KEY, id);
  }
  return id;
}

export async function api<T>(url: string, init: RequestInit & { token?: string } = {}): Promise<{ ok: boolean; status: number; data: T & { error?: string } }> {
  const headers: Record<string, string> = { "Content-Type": "application/json", "x-device-id": getDeviceId() };
  if (init.token) headers.Authorization = `Bearer ${init.token}`;
  const res = await fetch(url, { ...init, headers: { ...headers, ...(init.headers as Record<string, string> | undefined) }, cache: "no-store" }).catch(() => null);
  if (!res) return { ok: false, status: 0, data: { error: "Network error. Check your connection." } as T & { error?: string } };
  const data = await res.json().catch(() => ({})) as T & { error?: string };
  return { ok: res.ok, status: res.status, data };
}

/** Poll a URL while the page is visible. Returns the latest data and a manual refresh. */
export function usePoll<T>(url: string | null, everyMs: number, token?: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<{ status: number; msg: string } | null>(null);
  const urlRef = useRef(url);
  urlRef.current = url;

  const refresh = useCallback(async () => {
    if (!urlRef.current) return;
    const r = await api<T>(urlRef.current, { token });
    if (r.ok) { setData(r.data); setError(null); }
    else setError({ status: r.status, msg: r.data.error ?? `Error ${r.status}` });
  }, [token]);

  useEffect(() => {
    if (!url) return;
    refresh();
    const t = setInterval(() => { if (document.visibilityState === "visible") refresh(); }, everyMs);
    return () => clearInterval(t);
  }, [url, everyMs, refresh]);

  return { data, error, refresh, setData };
}

/** Server-clock countdown: uses the server's `now` to correct for phone clock drift. */
export function useCountdown(endsAt: number, serverNow: number | undefined) {
  const offset = useRef(0);
  useEffect(() => { if (serverNow) offset.current = serverNow - Date.now(); }, [serverNow]);
  const [left, setLeft] = useState(0);
  useEffect(() => {
    const step = () => setLeft(Math.max(0, endsAt - (Date.now() + offset.current)));
    step();
    const t = setInterval(step, 100);
    return () => clearInterval(t);
  }, [endsAt]);
  return left;
}

export const OPTION_SHAPES = ["◆", "●", "▲", "■"];
export const OPTION_CLASS = ["opt-a", "opt-b", "opt-c", "opt-d"];

/** Organiser token kept for this browser tab only, as on the speaker labels page. */
export function useOrganiserToken() {
  const [token, setTokenState] = useState("");
  const [ready, setReady] = useState(false);
  useEffect(() => { setTokenState(sessionStorage.getItem(TOKEN_KEY) ?? ""); setReady(true); }, []);
  const setToken = (t: string) => { sessionStorage.setItem(TOKEN_KEY, t); setTokenState(t); };
  const clear = () => { sessionStorage.removeItem(TOKEN_KEY); setTokenState(""); };
  return { token, ready, setToken, clear };
}

export function TokenGate({ onSubmit, error }: { onSubmit: (t: string) => void; error?: string }) {
  const [t, setT] = useState("");
  return <form className="token-gate" onSubmit={e => { e.preventDefault(); if (t) onSubmit(t); }}>
    <p>Organiser access</p>
    <input type="password" value={t} onChange={e => setT(e.target.value)} placeholder="Organiser token" aria-label="Organiser token" autoComplete="off" autoFocus />
    <button className="btn primary block" disabled={!t}>Continue</button>
    {error && <p className="status-inline error" role="status">{error}</p>}
  </form>;
}
