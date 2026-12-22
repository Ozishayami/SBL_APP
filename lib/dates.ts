/** Event date helpers shared by the organiser forms and the server. Dates are YYYY-MM-DD (no time zone). */
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** Weekday, day, month and year of a YYYY-MM-DD date. */
export const isoParts = (iso: string) => { const d = new Date(iso + "T00:00:00Z"); return { wd: WEEKDAYS[d.getUTCDay()]!, day: d.getUTCDate(), mon: MONTHS[d.getUTCMonth()]!, year: d.getUTCFullYear() }; };
/** "Mon 6" for a day tab. */
export const dayTabLabel = (iso: string) => { const p = isoParts(iso); return `${p.wd} ${p.day}`; };
/** "6 – 8 Jan 2027", "30 Jan – 2 Feb 2027" or "6 Jan 2027". */
export function rangeLabel(isos: string[]): string {
  const sorted = [...isos].sort(); if (!sorted.length) return "";
  const a = isoParts(sorted[0]!), b = isoParts(sorted[sorted.length - 1]!);
  if (sorted.length === 1 || sorted[0] === sorted[sorted.length - 1]) return `${a.day} ${a.mon} ${a.year}`;
  if (a.year !== b.year) return `${a.day} ${a.mon} ${a.year} – ${b.day} ${b.mon} ${b.year}`;
  return a.mon === b.mon ? `${a.day} – ${b.day} ${a.mon} ${a.year}` : `${a.day} ${a.mon} – ${b.day} ${b.mon} ${a.year}`;
}

/** "45 min", "1 h 5 min", "2 h": rounds to the minute first so 1:59:40 reads "2 h", not "1 h 60 min". */
export function fmtDuration(sec: number): string {
  const total = Math.max(1, Math.round(sec / 60));
  if (total < 60) return `${total} min`;
  const h = Math.floor(total / 60), m = total % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}
