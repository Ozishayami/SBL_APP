"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { setProgramme, type Programme } from "@/lib/data";

/**
 * Installs the organisers' programme (from the server layout) into lib/data's
 * live bindings before any page renders, and keeps it fresh: re-checks every
 * minute and whenever the app comes back to the foreground.
 */
const Ctx = createContext<{ v: string; refresh: (fresh?: boolean) => Promise<void> }>({ v: "", refresh: async () => {} });

export function ProgrammeProvider({ initial, signedIn, children }: { initial: Programme; signedIn: boolean; children: React.ReactNode }) {
  const [p, setP] = useState(initial);
  const applied = useRef("");
  if (applied.current !== p.v) { setProgramme(p); applied.current = p.v; } // before children render

  useEffect(() => { if (initial.v !== p.v) setP(initial); }, [initial]); // eslint-disable-line react-hooks/exhaustive-deps

  const refresh = useCallback(async (fresh = true) => {
    const r = await fetch(`/api/programme${fresh ? "?fresh=1" : ""}`, { cache: "no-store" }).catch(() => null);
    if (!r?.ok) return;
    const next = await r.json() as Programme;
    setP(cur => cur.v === next.v ? cur : next);
  }, []);

  useEffect(() => {
    if (!signedIn) return;
    const t = setInterval(() => { if (!document.hidden) refresh(false); }, 60_000);
    const onVis = () => { if (!document.hidden) refresh(false); };
    document.addEventListener("visibilitychange", onVis);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", onVis); };
  }, [signedIn, refresh]);

  return <Ctx.Provider value={{ v: p.v, refresh }}>{children}</Ctx.Provider>;
}

/** Re-render this component when the programme changes; `refresh` after an edit. */
export const useProgramme = () => useContext(Ctx);
