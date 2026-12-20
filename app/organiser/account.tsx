"use client";

import Link from "next/link";
import { signOut, useMe } from "@/components/auth";

export function OrganiserAccount() {
  const me = useMe();
  return <div className="account-card">
    <span>{me ? <>Signed in as <strong>{me.name}</strong> · organiser</> : "\u00a0"}</span>
    <span className="org-top-actions">
      <Link href="/" className="btn small">Open app</Link>
      <button className="btn small" onClick={signOut}>Sign out</button>
    </span>
  </div>;
}
