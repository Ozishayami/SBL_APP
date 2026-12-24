"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { getEvent } from "@/lib/data";
import { usePoll } from "@/components/interact";
import { useProgramme } from "@/components/programme";
import { Qr } from "@/components/qr";

/** The screen or tablet at the entrance. Its QR changes every 30 seconds, so people check in by being there. */
export default function DoorPage() {
  useProgramme();
  const { slug } = useParams<{ slug: string }>();
  const ev = getEvent(slug);
  const { data, error } = usePoll<{ code: string; door: string; open: boolean }>(`/api/admin/events/${slug}/door`, 10_000);
  const [origin, setOrigin] = useState("");
  useEffect(() => { setOrigin(window.location.origin); }, []);
  useEffect(() => { // keep the screen on where the browser allows it
    let lock: { release: () => Promise<void> } | undefined;
    const on = () => { if (!document.hidden) (navigator as { wakeLock?: { request: (t: "screen") => Promise<typeof lock> } }).wakeLock?.request("screen").then(l => { lock = l; }).catch(() => {}); };
    on(); document.addEventListener("visibilitychange", on);
    return () => { document.removeEventListener("visibilitychange", on); lock?.release().catch(() => {}); };
  }, []);
  return <main className="door">
    <Link className="door-close" href={`/organiser/programme/${slug}?tab=attendance`}>Close</Link>
    <h1>{ev?.title ?? "Check in"}</h1>
    <p>Scan with your phone’s camera to check in</p>
    {data && origin ? <Qr value={`${origin}/join?c=${data.code}&d=${data.door}`} size={340} label="Check-in QR code" /> : <div className="door-wait">{error?.msg ?? "Loading…"}</div>}
    {data && <p className="door-code">No camera? Go to <b>{origin.replace(/^https?:\/\//, "")}/join</b> and enter <b>{data.code}</b>, then see the desk.</p>}
    {data && error && <p className="status-inline error" role="alert">Offline: this QR code will stop working in a few minutes.</p>}
  </main>;
}
