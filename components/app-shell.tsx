"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { getEvent, fmtTime } from "@/lib/data";
import { usePlayer } from "./player";
import { VenueWatch } from "./venue";
import { EventMark } from "./ui";
import { CalendarIcon, HomeIcon, PauseIcon, PlayIcon, SearchIcon, UserIcon } from "./icons";

const TABS = [
  { href: "/", label: "Home", Icon: HomeIcon },
  { href: "/explore", label: "Explore", Icon: SearchIcon },
  { href: "/calendar", label: "Calendar", Icon: CalendarIcon },
  { href: "/profile", label: "Profile", Icon: UserIcon },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  // No tab bar on full-screen views, sign-in, and session Q&A (open to people who aren't signed in).
  const immersive = path.startsWith("/listen") || path.startsWith("/organiser") || path.startsWith("/display") || path.startsWith("/play")
    || path === "/signin" || path === "/join" || path === "/welcome" || path === "/onboarding" || /^\/sessions\/[^/]+\/qa$/.test(path);
  const { track } = usePlayer();
  const wide = path.startsWith("/organiser/quiz/") || path.startsWith("/display/"); // projector screen
  const admin = path.startsWith("/organiser") && !wide;
  const tabIndex = TABS.findIndex(({ href }) => href === "/" ? path === "/" : path.startsWith(href)); // staff console: full width, desktop-first
  return <div className={`shell ${track && !immersive ? "has-mini" : ""}${wide ? " wide" : ""}${admin ? " admin-shell" : ""}`}>
    <div className="screen">{children}</div>
    <VenueWatch />
    {!immersive && <div className="dock">
      <MiniPlayer />
      <nav className={tabIndex < 0 ? "tabbar none" : "tabbar"} aria-label="Main" style={{ "--i": tabIndex } as React.CSSProperties}>
        <i className="glider" aria-hidden />
        {TABS.map(({ href, label, Icon }) => {
          const active = href === "/" ? path === "/" : path.startsWith(href);
          return <Link key={href} href={href} className={active ? "tab active" : "tab"} aria-current={active ? "page" : undefined}>
            <Icon size={23} /><span>{label}</span>
          </Link>;
        })}
      </nav>
    </div>}
  </div>;
}

function MiniPlayer() {
  const { track, playing, position, toggle } = usePlayer();
  if (!track) return null;
  const event = getEvent(track.session.eventSlug);
  const pct = track.kind === "live" ? 100 : track.duration ? Math.min(100, (position / track.duration) * 100) : 0;
  return <div className="mini">
    <Link href={`/listen/${track.id}`} className="mini-main" aria-label={`Open player: ${track.title}`}>
      {event && <EventMark event={event} size={40} />}
      <span className="mini-text">
        <strong>{track.title}</strong>
        <small>{track.kind === "live" ? <><i className="live-dot" /> Live · {event?.shortTitle}</> : `${fmtTime(track.duration - position)} left`}</small>
      </span>
    </Link>
    <button className="mini-btn" onClick={toggle} aria-label={playing ? "Pause" : "Play"}>{playing ? <PauseIcon size={20} /> : <PlayIcon size={20} />}</button>
    <span className="mini-progress" style={{ width: `${pct}%` }} />
  </div>;
}
