"use client";

import { useEffect, useState } from "react";
import type { Notice } from "@/lib/notices";
import { api } from "@/components/interact";

export type MyNotice = Notice & { unread: boolean };

/** Notices from followed bodies (null while loading); checked again when the app comes back to the front. */
export function useNotices(): MyNotice[] | null {
  const [items, setItems] = useState<MyNotice[] | null>(null);
  useEffect(() => {
    let live = true;
    const load = async () => {
      const r = await api<{ items: MyNotice[] }>("/api/me/notices");
      if (live) setItems(cur => r.ok ? r.data.items : cur ?? []);
    };
    const onVis = () => { if (!document.hidden) load(); };
    load();
    document.addEventListener("visibilitychange", onVis);
    return () => { live = false; document.removeEventListener("visibilitychange", onVis); };
  }, []);
  return items;
}
