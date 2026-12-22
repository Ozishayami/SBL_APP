import { expect, it } from "vitest";
import { calendarDays, openingDay } from "@/lib/calendar";
import { SAMPLE_PROGRAMME, type SblEvent, type Session } from "@/lib/data";

const ev = (slug: string, days: SblEvent["days"]) => ({ slug, days }) as SblEvent;
const ses = (id: string, eventSlug: string, day: number, start: string) => ({ id, eventSlug, day, start }) as Session;

it("puts real sessions on their event's real dates", () => {
  const days = calendarDays(
    [ev("agm", [{ day: 1, label: "Day 1", date: "", iso: "2027-03-01" }, { day: 2, label: "Day 2", date: "", iso: "2027-03-02" }]), ev("tba", [{ day: 1, label: "Day 1", date: "" }])],
    [ses("b", "agm", 1, "11:00"), ses("a", "agm", 1, "09:00"), ses("c", "agm", 2, "09:00"), ses("x", "tba", 1, "09:00")], false);
  expect(days.map(d => [d.key, d.w, d.sessions.map(s => s.id)])).toEqual([["2027-03-01", "Mon", ["a", "b"]], ["2027-03-02", "Tue", ["c"]]]);
  expect(openingDay(days, "2027-03-02")).toBe("2027-03-02");
  expect(openingDay(days, "2028-01-01")).toBe("2027-03-02");
  expect(openingDay([], "2028-01-01")).toBe("");
});
it("still places every sample session", () => {
  const days = calendarDays(SAMPLE_PROGRAMME.events, SAMPLE_PROGRAMME.sessions, true);
  expect(days.flatMap(d => d.sessions).length).toBe(SAMPLE_PROGRAMME.sessions.length);
});
