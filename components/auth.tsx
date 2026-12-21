"use client";

import { useEffect, useState } from "react";

export type Me = { id: string; username: string; name: string; role: "member" | "organiser"; onboarded?: boolean; title?: string; organization?: string; photo?: string };

/** The signed-in user (undefined while loading, null when signed out). */
export function useMe(): Me | null | undefined {
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    fetch("/api/auth/me", { cache: "no-store" })
      .then(r => r.ok ? r.json() : { user: null })
      .then((d: { user: Me | null }) => { if (live) setMe(d.user); })
      .catch(() => { if (live) setMe(null); });
    return () => { live = false; };
  }, []);
  return me;
}

/** Remembers on this device that the member finished their profile, so the gate never sends them back. */
const OB_KEY = (uid: string) => `sbl_onboarded:${uid}`;
export const markOnboarded = (uid: string) => { try { localStorage.setItem(OB_KEY(uid), "1"); } catch { /* private mode */ } };
export const onboardedHere = (uid: string) => { try { return localStorage.getItem(OB_KEY(uid)) === "1"; } catch { return false; } };

/** Fresh signed-in state from the server (not the copy fetched when the app opened). */
export const fetchMe = (): Promise<Me | null> =>
  fetch("/api/auth/me", { cache: "no-store" }).then(r => r.ok ? r.json() : { user: null }).then((d: { user: Me | null }) => d.user).catch(() => null);

export async function signOut() {
  await fetch("/api/auth/signout", { method: "POST" }).catch(() => null);
  window.location.href = "/signin";
}

export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]!.toUpperCase()).join("") || "?";

export function BrandLogo({ height = 44 }: { height?: number }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <span className="brand-logo"><img src="/brand/sbl-logo.png" alt="NBA Section on Business Law" height={height} style={{ height, width: "auto" }} /></span>;
}
