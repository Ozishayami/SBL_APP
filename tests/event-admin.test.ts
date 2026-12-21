import { describe, expect, it } from "vitest";
import { cleanEvent, forViewer, buildProgramme } from "@/lib/programme-store";
import { rangeLabel, dayTabLabel } from "@/lib/dates";
import { announcementFeed } from "@/lib/data";

describe("event details", () => {
  it("fills day labels and the date range from real dates", () => {
    const r = cleanEvent({ title: "Annual Conference 2027", days: [{ label: "Day 1", iso: "2027-01-06" }, { label: "Day 2", iso: "2027-01-07" }] });
    expect(r.ok && r.value.days).toEqual([{ day: 1, label: "Day 1", date: "Wed 6", iso: "2027-01-06" }, { day: 2, label: "Day 2", date: "Thu 7", iso: "2027-01-07" }]);
    expect(r.ok && r.value.dateLabel).toBe("6 – 7 Jan 2027");
    expect(rangeLabel(["2027-01-30", "2027-02-02"])).toBe("30 Jan – 2 Feb 2027");
    expect(dayTabLabel("2027-02-02")).toBe("Tue 2");
  });
  it("validates links, contacts, sponsors and documents", () => {
    const r = cleanEvent({ title: "E", registrationUrl: "sbl.org/register", contactEmail: "Events@SBL.org", cpdPoints: 6, rooms: ["Main hall", "Main hall", " Hall B "],
      sponsors: [{ name: "Bank", tier: "Gold", url: "bank.com" }, { name: "" }], resources: [{ title: "Booklet", url: "https://x.org/b.pdf" }] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value).toMatchObject({ registrationUrl: "https://sbl.org/register", contactEmail: "events@sbl.org", cpdPoints: 6, rooms: ["Main hall", "Hall B"],
      sponsors: [{ name: "Bank", tier: "Gold", url: "https://bank.com" }], resources: [{ title: "Booklet", url: "https://x.org/b.pdf" }] });
    expect(cleanEvent({ title: "E", contactEmail: "nope" }).ok).toBe(false);
    expect(cleanEvent({ title: "E", resources: [{ title: "No link" }] }).ok).toBe(false);
    expect(cleanEvent({ title: "E", mapUrl: "not a url with spaces" }).ok).toBe(false);
  });
  it("hides draft events from members", () => {
    const pub = { $id: "pub", data: JSON.stringify({ title: "Pub", days: [{ day: 1, label: "Day 1", date: "" }], status: "upcoming", announcements: [{ id: "an00000001", title: "Hello", at: 2 }] }), sort: 1 };
    const draft = { $id: "draft", data: JSON.stringify({ title: "Draft", published: false, days: [{ day: 1, label: "Day 1", date: "" }], status: "upcoming" }), sort: 2 };
    const ses = [{ $id: "s1", event_slug: "draft", data: JSON.stringify({ title: "Secret", day: 1, start: "09:00", end: "10:00", speakerIds: [] }) }];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const p = buildProgramme([pub, draft] as any, ses as any, [], []);
    expect(forViewer(p, true).events.map(e => e.slug)).toEqual(["pub", "draft"]);
    const m = forViewer(p, false);
    expect(m.events.map(e => e.slug)).toEqual(["pub"]);
    expect(m.sessions).toEqual([]);
    expect(announcementFeed(m.events).map(a => a.title)).toEqual(["Hello"]);
  });
});
