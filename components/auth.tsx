"use client";

import { useEffect, useState } from "react";

export type Me = { id: string; username: string; name: string; role: "member" | "organiser"; onboarded?: boolean; title?: string; organization?: string };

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

export async function signOut() {
  await fetch("/api/auth/signout", { method: "POST" }).catch(() => null);
  window.location.href = "/signin";
}

export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]!.toUpperCase()).join("") || "?";

export function BrandLogo({ height = 44 }: { height?: number }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <span className="brand-logo"><img src="/brand/sbl-logo.png" alt="NBA Section on Business Law" height={height} style={{ height, width: "auto" }} /></span>;
}
