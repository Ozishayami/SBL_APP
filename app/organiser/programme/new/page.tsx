"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/components/interact";
import { useProgramme } from "@/components/programme";
import { ChevronLeft } from "@/components/icons";
import { blankEvent, EventForm, eventPayload } from "../forms";

export default function NewEvent() {
  const router = useRouter();
  const { refresh } = useProgramme();
  const [v, setV] = useState(blankEvent());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError("");
    const r = await api<{ event: { slug: string } }>("/api/admin/events", { method: "POST", body: JSON.stringify(eventPayload(v)) });
    if (!r.ok) { setBusy(false); setError(r.data.error ?? "Could not save."); return; }
    await refresh();
    router.push(`/organiser/programme/${r.data.event.slug}?tab=programme`);
  };
  return <main className="page organiser">
    <header className="page-top compact"><Link href="/organiser/events" className="round-btn" aria-label="Back to events"><ChevronLeft /></Link></header>
    <h1 className="title-lg">New event</h1>
    <p className="lede">The event stays a draft, visible only to organisers, until you publish it.</p>
    <form className="member-form event-form" onSubmit={save}>
      <EventForm value={v} onChange={setV} />
      {error && <p className="status-msg error" role="alert">{error}</p>}
      <button className="btn primary" disabled={busy}>{busy ? "Saving…" : "Create event"}</button>
    </form>
  </main>;
}
