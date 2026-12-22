"use client";

import { useEffect, useSyncExternalStore } from "react";
import { api } from "@/components/interact";

/** Bodies the signed-in person follows; kept on their account. Null until loaded. */
let ids: string[] | null = null;
let loading = false;
const subs = new Set<() => void>();
const set = (next: string[]) => { ids = next; subs.forEach(f => f()); };
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

async function load() {
  if (ids || loading) return;
  loading = true;
  const r = await api<{ following: string[] }>("/api/me/following");
  loading = false;
  if (r.ok) set(r.data.following);
}

export function useFollowing() {
  const following = useSyncExternalStore(subscribe, () => ids, () => null);
  useEffect(() => { load(); }, []);
  return following;
}

/** Returns an error message, or "" when saved. */
export async function follow(id: string, on: boolean): Promise<string> {
  const before = ids ?? [];
  set(on ? [...before, id] : before.filter(x => x !== id)); // show it at once
  const r = await api<{ following: string[] }>("/api/me/following", { method: "PUT", body: JSON.stringify({ id, on }) });
  set(r.ok ? r.data.following : before);
  return r.ok ? "" : r.data.error ?? "Could not save.";
}
