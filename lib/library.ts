import { bodyOf } from "@/lib/bodies";
import type { Resource, SblEvent, Session } from "@/lib/data";
import { PRACTICE_AREAS } from "@/lib/practice-areas";

/** Lists behind Home, the body pages and the topic pages. Drafts are left out, for organisers too, so they see what members see. */
export const topicId = (area: string) => area.toLowerCase().replace(/&/g, "and").replace(/[^a-z]+/g, "-");
export const topicFrom = (id: string) => PRACTICE_AREAS.find(a => topicId(a) === id);

const published = (e: SblEvent | undefined): e is SblEvent => Boolean(e) && e!.published !== false;
export const lastDate = (e: SblEvent) => e.days.map(d => d.iso ?? "").sort().pop() ?? "";
const firstDate = (e: SblEvent) => e.days.map(d => d.iso ?? "").filter(Boolean).sort()[0] ?? "";
const newest = (a: SblEvent, b: SblEvent) => lastDate(b).localeCompare(lastDate(a));

export type Scope = { body?: string; topic?: string };
export type Paper = Resource & { event: SblEvent };

export function library(all: SblEvent[], sessions: Session[], { body, topic }: Scope = {}) {
  const inBody = all.filter(e => published(e) && (!body || bodyOf(e).id === body));
  const bySlug = new Map(inBody.map(e => [e.slug, e]));
  const list = sessions.filter(s => bySlug.has(s.eventSlug) && (!topic || s.areas?.includes(topic)));
  const slugs = new Set(list.map(s => s.eventSlug));
  const events = inBody.filter(e => !topic || slugs.has(e.slug));
  return {
    events: [...events].sort(newest),
    sessions: list,
    /** Sessions with slides, newest event first. */
    decks: list.filter(s => s.slides.length).sort((a, b) => newest(bySlug.get(a.eventSlug)!, bySlug.get(b.eventSlug)!)),
    papers: topic ? [] : [...events].sort(newest).flatMap(e => (e.resources ?? []).map((r): Paper => ({ ...r, event: e }))),
  };
}

/** Events still to come, soonest first; undated ones last. */
export const upcomingEvents = (events: SblEvent[], today: string) => events
  .filter(e => published(e) && e.status === "upcoming" && (!lastDate(e) || lastDate(e) >= today))
  .sort((a, b) => (firstDate(a) || "9999").localeCompare(firstDate(b) || "9999"));

/** Every topic, those with sessions first. */
export function allTopics(events: SblEvent[], sessions: Session[]): string[] {
  const used = topicsIn(events, sessions).map(t => t.area);
  return [...used, ...PRACTICE_AREAS.filter(a => !used.includes(a))];
}

/** Topics that have at least one published session, most sessions first. */
export function topicsIn(events: SblEvent[], sessions: Session[]): { area: string; count: number }[] {
  const seen = new Map<string, number>();
  for (const s of library(events, sessions).sessions) for (const a of s.areas ?? []) seen.set(a, (seen.get(a) ?? 0) + 1);
  return [...seen].map(([area, count]) => ({ area, count })).sort((a, b) => b.count - a.count || a.area.localeCompare(b.area));
}
