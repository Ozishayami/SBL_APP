"use client";

import { useCallback, useEffect, useState } from "react";
import { addHighlight, parseHighlights, removeHighlight, setNote, STORAGE_KEY, type Highlight } from "@/lib/bookmarks";

/** Highlights saved on this device; stays in sync across tabs and screens. */
export function useHighlights() {
  const [list, setList] = useState<Highlight[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const read = () => setList(parseHighlights(localStorage.getItem(STORAGE_KEY)));
    read();
    setReady(true);
    const onStorage = (e: StorageEvent) => { if (e.key === STORAGE_KEY) read(); };
    const onLocal = () => read();
    window.addEventListener("storage", onStorage);
    window.addEventListener("sbl-highlights", onLocal);
    return () => { window.removeEventListener("storage", onStorage); window.removeEventListener("sbl-highlights", onLocal); };
  }, []);

  const commit = useCallback((fn: (l: Highlight[]) => Highlight[]) => {
    const next = fn(parseHighlights(localStorage.getItem(STORAGE_KEY)));
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      return false; // storage full or blocked (e.g. private mode)
    }
    setList(next);
    window.dispatchEvent(new Event("sbl-highlights"));
    return true;
  }, []);

  return {
    list,
    ready,
    add: (h: Omit<Highlight, "id" | "createdAt">, textFor: (s: number, e: number) => string) => commit(l => addHighlight(l, h, textFor)),
    remove: (id: string) => commit(l => removeHighlight(l, id)),
    note: (id: string, text: string) => commit(l => setNote(l, id, text)),
    restore: (h: Highlight) => commit(l => [h, ...l.filter(x => x.id !== h.id)]),
  };
}
