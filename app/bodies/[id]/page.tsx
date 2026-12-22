"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { getBody, type Body } from "@/lib/bodies";
import { events, sessions } from "@/lib/data";
import { library } from "@/lib/library";
import { useMe } from "@/components/auth";
import { follow, useFollowing } from "@/components/following";
import { BodyMark, DeckCard, EventCard, LibrarySections, PaperRow, RecordingRow, recordingsIn } from "@/components/library";
import { usePlayer } from "@/components/player";
import { useProgramme } from "@/components/programme";
import { Avatar } from "@/components/ui";
import { ChevronLeft, ChevronRight, MoreIcon } from "@/components/icons";

const TABS = [["overview", "Overview"], ["events", "Events"], ["recordings", "Recordings"], ["documents", "Documents"], ["directors", "Directors"]] as const;
type Tab = typeof TABS[number][0];

export default function BodyPage() {
  useProgramme(); // re-render when the programme changes
  usePlayer(); // and when recordings arrive
  const router = useRouter();
  const body = getBody(useParams<{ id: string }>().id);
  const [tab, setTab] = useState<Tab>("overview");
  // The tab stays in the address, so Back from an event or recording returns to it.
  useEffect(() => { const t = new URLSearchParams(window.location.search).get("tab"); if (TABS.some(([k]) => k === t)) setTab(t as Tab); }, []);
  if (!body) return <main className="page"><p className="empty">No such body.</p><Link href="/bodies" className="btn">See all bodies</Link></main>;
  const brief = Boolean(body.about) && body.about.length <= 120 && !body.about.includes("\n"); // fits under the name, so no About section
  const pick = (t: Tab) => { setTab(t); window.history.replaceState(null, "", t === "overview" ? `/bodies/${body.id}` : `/bodies/${body.id}?tab=${t}`); };

  return <main className="page">
    <header className="page-top"><button className="round-btn" onClick={() => router.back()} aria-label="Back"><ChevronLeft /></button><BodyActions body={body} /></header>
    <section className="event-hero">
      <BodyMark body={body} size={72} />
      <h1>{body.name}</h1>
      <p>{brief ? body.about : body.short}</p>
    </section>
    <div className="body-tabs" role="tablist" aria-label={body.name}>
      {TABS.map(([k, label]) => <button key={k} role="tab" id={`tab-${k}`} aria-controls="body-panel" aria-selected={tab === k} className={tab === k ? "on" : ""}
        onClick={e => { pick(k); e.currentTarget.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" }); }}>{label}</button>)}
    </div>
    <div role="tabpanel" id="body-panel" aria-labelledby={`tab-${tab}`}>
      {tab === "overview" ? <>
        {body.about && !brief && <About text={body.about} />}
        <LibrarySections scope={{ body: body.id }} />
      </> : <div className="section"><TabList body={body} tab={tab} /></div>}
    </div>
  </main>;
}

function TabList({ body, tab }: { body: Body; tab: Tab }) {
  const l = library(events, sessions, { body: body.id });
  if (tab === "events") return l.events.length ? <div className="event-stack">{l.events.map(e => <EventCard key={e.slug} event={e} />)}</div> : <p className="empty">No events yet.</p>;
  if (tab === "recordings") {
    const recs = recordingsIn({ body: body.id });
    return recs.length ? <ul className="list">{recs.map(r => <RecordingRow key={r.id} r={r} />)}</ul> : <p className="empty">No recordings yet.</p>;
  }
  if (tab === "documents") return !l.decks.length && !l.papers.length ? <p className="empty">No slides or papers yet.</p> : <>
    {l.decks.length > 0 && <><div className="section-head"><h2>Slides</h2></div><div className="hscroll cards">{l.decks.map(s => <DeckCard key={s.id} session={s} />)}</div></>}
    {l.papers.length > 0 && <div className={l.decks.length ? "section" : ""}><div className="section-head"><h2>Papers and documents</h2></div><ul className="list">{l.papers.map(p => <PaperRow key={p.event.slug + p.url + p.title} p={p} />)}</ul></div>}
  </>;
  return body.directors ? <ul className="list">{body.directors.map((d, i) => <li key={i} className="row">
    <Avatar speaker={{ name: d.name, initials: d.name.split(/\s+/).slice(0, 2).map(w => w[0]!.toUpperCase()).join(""), hue: 226, photo: d.photo && `/api/slides/${d.photo}` }} size={48} />
    <span className="row-body"><strong>{d.name}</strong>{d.role && <span className="row-text">{d.role}</span>}</span>
  </li>)}</ul> : <p className="empty">No directors listed yet.</p>;
}

/** First lines of the about; a longer one fades out behind "Read more". */
function About({ text }: { text: string }) {
  const p = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);
  useEffect(() => {
    const el = p.current;
    if (!el || open) return;
    const check = () => setLong(el.scrollHeight > el.clientHeight + 4);
    check();
    const seen = new ResizeObserver(check);
    seen.observe(el);
    return () => seen.disconnect();
  }, [text, open]);
  return <section className={`section about${open ? " open" : long ? " long" : ""}`}>
    <h2>About</h2>
    <p ref={p} id="body-about">{text}</p>
    {(long || open) && <button className="read-more" aria-expanded={open} aria-controls="body-about" onClick={() => setOpen(o => !o)}>{open ? "Show less" : "Read more"}<ChevronRight size={16} /></button>}
  </section>;
}

function BodyActions({ body }: { body: Body }) {
  const following = useFollowing();
  const me = useMe();
  const [menu, setMenu] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    if (!menu) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setMenu(false); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [menu]);
  const on = Boolean(following?.includes(body.id));
  return <div className="body-actions">
    <button className="round-btn" aria-label="More" aria-expanded={menu} onClick={() => setMenu(m => !m)}><MoreIcon /></button>
    <button className={`pill-btn${on ? " on" : ""}`} aria-pressed={on} disabled={!following} onClick={async () => setErr(await follow(body.id, !on))}>{on ? "Following" : "Follow"}</button>
    {menu && <>
      <div className="menu-away" onClick={() => setMenu(false)} />
      <div className="menu">
        <Link href="/bodies">All NBA bodies</Link>
        {me?.role === "organiser" && <Link href={`/organiser/bodies/${body.id}`}>Edit this body</Link>}
      </div>
    </>}
    {err && <p className="status-msg error" role="alert">{err}</p>}
  </div>;
}
