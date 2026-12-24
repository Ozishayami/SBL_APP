"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BrandLogo, signOut, useMe } from "@/components/auth";
import { BankIcon, CalendarIcon, ExternalIcon, GridIcon, LogoutIcon, SparkIcon, UsersIcon, WaveIcon } from "@/components/icons";

/** Staff console navigation. Organisers are platform operators, not attendees. */
const NAV = [
  { href: "/organiser", label: "Overview", Icon: GridIcon, match: (p: string) => p === "/organiser" },
  { href: "/organiser/events", label: "Events", Icon: CalendarIcon, match: (p: string) => /^\/organiser\/(events|programme|sessions)(\/|$)/.test(p) },
  { href: "/organiser/bodies", label: "Bodies", Icon: BankIcon, match: (p: string) => p.startsWith("/organiser/bodies") },
  { href: "/organiser/live", label: "Audio & recordings", Icon: WaveIcon, match: (p: string) => p.startsWith("/organiser/live") },
  { href: "/organiser/quizzes", label: "Quizzes", Icon: SparkIcon, match: (p: string) => /^\/organiser\/quiz/.test(p) },
  { href: "/organiser/members", label: "Accounts", Icon: UsersIcon, match: (p: string) => p.startsWith("/organiser/members") },
];

export function AdminFrame({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const me = useMe();
  // The quiz host and entrance screens face the audience: no console chrome.
  if (/^\/organiser\/(quiz\/[^/]+|programme\/[^/]+\/door)$/.test(path)) return <>{children}</>;
  return <div className="admin">
    <header className="admin-top">
      <Link href="/organiser" className="admin-brand" aria-label="Control room home">
        <BrandLogo height={28} />
        <span>Control room</span>
      </Link>
      <span className="admin-user">
        {me && <span className="admin-who"><strong>{me.name}</strong><small>Staff</small></span>}
        <a className="admin-icon-btn" href="/explore" target="_blank" rel="noreferrer" title="See what members see, in a new tab"><ExternalIcon size={17} /><span>Member view</span></a>
        <button className="admin-icon-btn" onClick={signOut} title="Sign out"><LogoutIcon size={17} /><span>Sign out</span></button>
      </span>
    </header>
    <nav className="admin-nav" aria-label="Control room">
      {NAV.map(({ href, label, Icon, match }) => {
        const on = match(path);
        return <Link key={href} href={href} className={on ? "on" : ""} aria-current={on ? "page" : undefined}><Icon size={18} /><span>{label}</span></Link>;
      })}
    </nav>
    <div className="admin-main">{children}</div>
  </div>;
}
