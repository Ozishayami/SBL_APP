import Link from "next/link";
import { events, isSampleProgramme, sessions as allSessions, speakersFor, getSession } from "@/lib/data";
import { loadProgramme } from "@/lib/programme-store";
import { listRecordings } from "@/lib/recordings-store";
import { listMembers } from "@/lib/auth/members";
import { muxConfigured } from "@/lib/mux";
import { EventsTable } from "./events-table";

export const dynamic = "force-dynamic";

type Attention = { key: string; level: "warn" | "bad"; text: string; detail?: string; href: string; action: string };

/** Control room overview: platform state, what needs attention, what's live. Only organisers reach /organiser. */
export default async function OrganiserHome() {
  await loadProgramme(true);
  const [recs, accounts] = await Promise.all([
    listRecordings({ includeHidden: true }).catch(() => []),
    listMembers().catch(() => []),
  ]);
  const real = !isSampleProgramme;
  const live = real ? allSessions.filter(s => s.status === "live" && s.track !== "Break") : [];
  const members = accounts.filter(a => a.role === "member" && a.active);
  const staff = accounts.filter(a => a.role === "organiser" && a.active);
  const processing = recs.filter(r => r.status !== "errored" && r.transcriptStatus !== "failed" && (r.status !== "ready" || r.transcriptStatus !== "ready"));

  const attention: Attention[] = [];
  if (!muxConfigured()) attention.push({ key: "mux", level: "bad", text: "Mux keys aren't set", detail: "Live audio and recording uploads need MUX_TOKEN_ID and MUX_TOKEN_SECRET in Vercel.", href: "/organiser/live", action: "Details" });
  if (real) {
    for (const e of events.filter(e => e.published === false)) attention.push({ key: "d" + e.slug, level: "warn", text: `${e.shortTitle || e.title} is a draft`, detail: "Members can't see it until you publish.", href: `/organiser/programme/${e.slug}`, action: "Review" });
    const visible = new Set(events.filter(e => e.published !== false).map(e => e.slug));
    const noSpeakers = allSessions.filter(s => visible.has(s.eventSlug) && s.track !== "Break" && !s.speakerIds.length);
    if (noSpeakers.length) attention.push({ key: "ns", level: "warn", text: `${noSpeakers.length} ${noSpeakers.length === 1 ? "session has" : "sessions have"} no speakers`, detail: noSpeakers.slice(0, 3).map(s => s.title).join(" · "), href: `/organiser/programme/${noSpeakers[0].eventSlug}?tab=programme`, action: "Add" });
  }
  for (const r of recs.filter(r => r.transcriptStatus === "failed" || r.status === "errored")) {
    const s = r.sessionId ? getSession(r.sessionId) : null;
    attention.push({ key: "r" + r.id, level: "bad", text: r.status === "errored" ? "A recording couldn't be processed" : "A transcript failed", detail: [r.title || s?.title, r.transcriptError].filter(Boolean).join(" · "), href: "/organiser/live", action: "Fix" });
  }
  const unlinked = recs.filter(r => !r.sessionId && !r.hidden && r.status === "ready");
  if (unlinked.length) attention.push({ key: "ul", level: "warn", text: `${unlinked.length} ${unlinked.length === 1 ? "recording isn't" : "recordings aren't"} linked to a session`, detail: "Members can't see a recording until it's linked.", href: "/organiser/live", action: "Link" });

  return <main className="page organiser">
    <div className="ops-head">
      <div><h1>Overview</h1><p>State of the platform and what needs doing.</p></div>
      <div className="ops-actions">
        <Link className="btn primary" href="/organiser/programme/new">New event</Link>
        <Link className="btn" href="/organiser/live#upload">Upload recording</Link>
        <Link className="btn" href="/organiser/members">Add account</Link>
      </div>
    </div>

    <div className="ops-stats">
      <div className="ops-stat"><small>Events</small><b>{real ? events.length : 0}</b><span>{real ? `${events.filter(e => e.published === false).length} draft` : "Sample programme showing"}</span></div>
      <div className="ops-stat"><small>Live now</small><b>{live.length}</b><span>{live.length === 1 ? "session" : "sessions"}</span></div>
      <div className="ops-stat"><small>Recordings</small><b>{recs.length}</b><span>{processing.length ? `${processing.length} processing` : "all processed"}</span></div>
      <div className="ops-stat"><small>Member accounts</small><b>{members.length}</b><span>{staff.length} staff</span></div>
    </div>

    <div className="ops-cols">
      <div>
        <section className="section">
          <div className="section-head"><h2>Events</h2></div>
          {real ? <EventsTable events={events} /> : <div className="ops-empty">
            <p>Members currently see the <strong>sample programme</strong>. It disappears when you create your first event.</p>
            <Link className="btn primary" style={{ marginTop: 12 }} href="/organiser/programme/new">Create the first event</Link>
          </div>}
        </section>

        <section className="section">
          <div className="section-head"><h2>Live now</h2></div>
          {live.length ? <ul className="ops-list">{live.map(s => <li key={s.id}>
            <span className="ops-dot live" aria-hidden />
            <span className="grow"><strong>{s.title}</strong><small>{[events.find(e => e.slug === s.eventSlug)?.shortTitle, `${s.start}–${s.end}`, s.room, speakersFor(s).map(p => p.name).join(", ")].filter(Boolean).join(" · ")}</small></span>
            <span className="org-links">
              <Link className="chip" href={`/organiser/sessions/${s.id}/display`}>Screen</Link>
              <Link className="chip" href={`/organiser/sessions/${s.id}/qa`}>Q&amp;A</Link>
              <Link className="chip" href={`/organiser/sessions/${s.id}/polls`}>Polls</Link>
              {s.delivery === "native" && <Link className="chip" href={`/organiser/sessions/${s.id}/captions`}>Captions</Link>}
            </span>
          </li>)}</ul> : <p className="ops-empty">No session is marked live. Set a session to Live in its event&apos;s Programme tab.</p>}
        </section>
      </div>

      <section className="section">
        <div className="section-head"><h2>Needs attention</h2></div>
        {attention.length ? <ul className="ops-list">{attention.map(a => <li key={a.key}>
          <span className={`ops-dot${a.level === "bad" ? " bad" : ""}`} aria-hidden />
          <span className="grow"><strong>{a.text}</strong>{a.detail && <small>{a.detail}</small>}</span>
          <Link className="chip" href={a.href}>{a.action}</Link>
        </li>)}</ul> : <p className="ops-empty">Nothing needs attention.</p>}
      </section>
    </div>
  </main>;
}
