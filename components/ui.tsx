import Link from "next/link";
import type { SessionStatus, Speaker, SblEvent } from "@/lib/data";
import { ChevronRight } from "./icons";

/** Rounded-square event mark (the app's equivalent of a company logo tile). */
/** Event cover: a centred crop of the event banner, else SBL navy with the event's initials. */
export function EventMark({ event, size = 48 }: { event: Pick<SblEvent, "monogram"> & { banner?: string }; size?: number }) {
  const style = { width: size, height: size, fontSize: size * 0.34 };
  if (event.banner) return <span className="mark banner" style={{ ...style, backgroundImage: `url(/api/slides/${event.banner})` }} role="img" aria-label="" />;
  return <span className="mark" style={style}>{event.monogram}</span>;
}

export function Avatar({ speaker, size = 40 }: { speaker: Pick<Speaker, "initials" | "hue" | "name"> & { photo?: string }; size?: number }) {
  // eslint-disable-next-line @next/next/no-img-element
  if (speaker.photo) return <img className="avatar photo" src={speaker.photo} alt="" title={speaker.name} width={size} height={size} style={{ width: size, height: size }} />;
  return <span className="avatar" title={speaker.name} style={{ width: size, height: size, fontSize: size * 0.36, background: `hsl(${speaker.hue} 30% 26%)`, color: `hsl(${speaker.hue} 60% 82%)` }}>{speaker.initials}</span>;
}

export function StatusPill({ status }: { status: SessionStatus }) {
  if (status === "live") return <span className="pill pill-live"><i className="live-dot" />Live</span>;
  if (status === "upcoming") return <span className="pill">Upcoming</span>;
  return <span className="pill pill-ended">Ended</span>;
}

export function SectionHeader({ title, sub, href }: { title: string; sub?: string; href?: string }) {
  const inner = <><h2>{title}{href ? <ChevronRight size={18} /> : null}</h2>{sub ? <p>{sub}</p> : null}</>;
  return <div className="section-head">{href ? <Link href={href}>{inner}</Link> : inner}</div>;
}

export function SampleNote({ children = "Sample content for design preview" }: { children?: React.ReactNode }) {
  return <p className="sample-note">{children}</p>;
}
