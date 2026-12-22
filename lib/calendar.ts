import { isoParts } from "@/lib/dates";
import type { SblEvent, Session } from "@/lib/data";

export type CalendarDay = { key: string; d: number; w: string; m: string; sessions: Session[] };

// The sample programme has no real dates; these stand in for them.
const SAMPLE_DATES: Record<string, string[]> = {
  "annual-conference": ["2026-12-20", "2026-12-21", "2026-12-22"],
  "fintech-webinar": ["2026-12-20"],
  "capital-markets-clinic": ["2027-01-08"],
};
const SAMPLE_OTHER = "2027-01-14";

/** Every dated event day with its sessions, in date order. Days without a date are left out. */
export function calendarDays(events: SblEvent[], sessions: Session[], sample: boolean): CalendarDay[] {
  const byDate = new Map<string, Session[]>();
  for (const e of events) {
    for (const day of e.days) {
      const iso = sample ? SAMPLE_DATES[e.slug]?.[day.day - 1] ?? SAMPLE_OTHER : day.iso;
      if (!iso) continue;
      byDate.set(iso, [...byDate.get(iso) ?? [], ...sessions.filter(s => s.eventSlug === e.slug && s.day === day.day)]);
    }
  }
  return [...byDate].sort(([a], [b]) => a.localeCompare(b)).map(([key, list]) => {
    const p = isoParts(key);
    return { key, d: p.day, w: p.wd, m: p.mon, sessions: list.sort((a, b) => a.start.localeCompare(b.start)) };
  });
}

/** The day to open on: today or the next one coming up, else the last. */
export const openingDay = (days: CalendarDay[], today: string) => (days.find(d => d.key >= today) ?? days[days.length - 1])?.key ?? "";
