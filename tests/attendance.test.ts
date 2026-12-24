import { beforeEach, describe, expect, it } from "vitest";
import { addUsage, buildReport, dayRecords, distance, isEventDay, move, normaliseCall, parseDelegates, place, present, sameName, toCsv, type Activity, type Attendee } from "@/lib/attendance";
import { doorToken, eventForCode, saveJoinSettings, validDoor } from "@/lib/attendance-store";
import { heard } from "@/lib/usage";

const at = (iso: string) => Date.parse(iso + "+01:00"); // Nigeria time
const person = (o: Partial<Attendee> = {}): Attendee => ({ slug: "e", memberId: "m1", name: "Ada Obi", call: "SCN012345", listed: true, joinedMs: 1, via: "code", moves: [], seenMs: 0, ...o });
const MIN = 60_000;

describe("call numbers and delegate lists", () => {
  it("reads one number however it is written", () => {
    for (const s of ["SCN 12345", "scn/012345", "012345", "SCN012345", " scn. 12345 "]) expect(normaliseCall(s)).toBe("SCN012345");
    for (const s of ["", "SCN", "0000", "abc", "!!"]) expect(normaliseCall(s)).toBeNull();
  });
  it("matches a name in any order, ignoring titles", () => {
    expect(sameName("Obi, Ada (Mrs)", "Ada Ngozi Obi")).toBe(true);
    expect(sameName("Mrs Ada Obi", "Mrs Bola Ade")).toBe(false);
  });
  it("uses the header row, not serial, phone or year columns", () => {
    const r = parseDelegates('S/N,Surname,First name,Phone,Year of call,SCN\n1,Obi,Ada,08012345678,2010,012345\n2,Bello,Musa,08087654321,1999,SCN 67890\n3,NoNumber,X,,,');
    expect(r).toEqual({ list: [{ call: "SCN012345", name: "Obi Ada" }, { call: "SCN067890", name: "Bello Musa" }], skipped: 1 });
  });
  it("works without a header", () => {
    expect(parseDelegates('1, "Obi, Ada", SCN 012345\nMusa Bello\t067890\t08012345678').list).toEqual([{ call: "SCN012345", name: "Obi, Ada" }, { call: "SCN067890", name: "Musa Bello" }]);
  });
});

describe("in the building", () => {
  it("counts arrivals, breaks and departures", () => {
    let a = move(person(), "in", "door", at("2027-03-01T09:00"));
    expect(present(a, at("2027-03-01T10:00"))).toBe(true);
    a = move(a, "out", "self", at("2027-03-01T12:00"));
    a = move(a, "in", "door", at("2027-03-01T13:00"));
    a = move(a, "out", "self", at("2027-03-01T15:00"));
    expect(present(a, at("2027-03-01T15:01"))).toBe(false);
    expect(dayRecords(a)).toEqual([{ day: "2027-03-01", first: at("2027-03-01T09:00"), last: at("2027-03-01T15:00"), minutes: 300, open: false }]);
  });
  it("empties at midnight in Nigeria and never invents a departure", () => {
    const a = move(person(), "in", "door", at("2027-03-01T09:00"));
    expect(present(a, at("2027-03-01T23:59"))).toBe(true);
    expect(present(a, at("2027-03-02T00:01"))).toBe(false);
    const b = move(a, "in", "door", at("2027-03-02T08:00"));
    expect(dayRecords(b).map(d => [d.day, d.open, d.minutes])).toEqual([["2027-03-01", true, 0], ["2027-03-02", true, 0]]);
  });
  it("scanning twice or leaving twice changes nothing", () => {
    const a = move(person(), "in", "door", 1e12);
    expect(move(a, "in", "door", 1e12 + MIN).moves).toHaveLength(1);
    const out = move(a, "out", "self", 1e12 + MIN);
    expect(move(out, "out", "staff", 1e12 + 2 * MIN)).toBe(out);
  });
  it("someone who says they left isn't brought back by location", () => {
    const seen = move(move(person(), "in", "location", 1e12), "out", "location", 1e12 + MIN);
    expect(move(seen, "out", "self", 1e12 + 2 * MIN).moves).toEqual([{ t: 1e12, d: "in", by: "location" }, { t: 1e12 + MIN, d: "out", by: "self" }]);
  });
  it("judges a phone's position with its accuracy", () => {
    const venue = { lat: 6.4281, lng: 3.4219, radius: 200 }, p = (north: number, accuracy: number) => ({ lat: venue.lat + north / 111_195, lng: venue.lng, accuracy });
    expect(distance(venue, p(1000, 0))).toBeCloseTo(1000, -1);
    expect(place(venue, p(50, 30))).toBe("inside");
    expect(place(venue, p(260, 80))).toBe("inside");
    expect(place(venue, p(2000, 50))).toBe("outside");
    expect(place(venue, p(100, 3000))).toBe("vague");
    expect(place(venue, p(5000, 5500))).toBe("vague");
  });
  it("opens on the event's days only", () => {
    const ev = { days: [{ iso: "2027-03-01" }] };
    expect(isEventDay(ev, at("2027-03-01T00:10"))).toBe(true);
    expect(isEventDay(ev, at("2027-03-02T00:10"))).toBe(false);
  });
});

describe("listening and slides", () => {
  const none: Activity = { slug: "e", memberId: "m1", sessions: {}, updatedMs: 0 };
  it("counts real seconds only", () => {
    expect(heard(1000, 1, 1)).toBe(1);
    expect(heard(1000, 16, 1)).toBe(1); // skipped forward
    expect(heard(1000, 2, 2)).toBe(1); // double speed
    expect(heard(1000, -15, 1)).toBe(0); // skipped back
  });
  it("can't be inflated by repeating a report", () => {
    let a = addUsage(none, [{ sessionId: "s", live: 180, slides: [0, 1], listening: true }], false, 1e12);
    a = addUsage(a, [{ sessionId: "s", live: 99999, slides: [1, 2, -1, 1.5, 9999] }], false, 1e12 + 60_000);
    expect(a.sessions.s).toEqual({ live: 255, online: 255, replay: 0, slides: [0, 1, 2] });
  });
  it("someone checked in at the venue isn't counted as online", () => {
    const now = 1e12, here = move(person(), "in", "door", now), away = person({ memberId: "m2", name: "Musa Bello" });
    const act = [addUsage({ ...none }, [{ sessionId: "s", live: 120, listening: true }], true, now), addUsage({ ...none, memberId: "m2" }, [{ sessionId: "s", live: 60, listening: true }], false, now), addUsage({ ...none, memberId: "m3" }, [{ sessionId: "s", slides: [0] }], false, now)];
    const r = buildReport([here, away], act, [{ id: "s", title: "S", day: 1, questions: 2, voters: 1 }], now + MIN);
    expect(r.totals).toEqual({ joined: 2, present: 1, checkedInToday: 1, attended: 1, listening: 2, live: 2, online: 1, slides: 1, replays: 0 });
    expect(r.sessions[0]).toMatchObject({ now: 2, live: 2, online: 1, slides: 1, liveMinutes: 2 });
    expect(buildReport([here], act, [], now + 6 * MIN).totals.listening).toBe(0);
  });
  it("the spreadsheet can't run a formula from a name", () => {
    const r = buildReport([move(person({ name: '=HYPERLINK("x")' }), "in", "door", at("2027-03-01T09:00"))], [], [], at("2027-03-01T10:00"));
    expect(toCsv(r.people)).toContain('"\'=HYPERLINK(""x"")",SCN012345,Yes,2027-03-01,09:00,Not recorded');
  });
});

describe("codes", () => {
  beforeEach(() => { process.env.SESSION_SECRET = "test-secret-test-secret-test-secret"; });
  it("a new code replaces the old one, and list-only needs a list", async () => {
    const a = await saveJoinSettings("ev1", {}); if (!a.ok) throw new Error();
    expect(await eventForCode(` ${a.settings.code.toLowerCase()} `)).toBe("ev1");
    expect((await saveJoinSettings("ev1", { listOnly: true })).ok).toBe(false);
    const b = await saveJoinSettings("ev1", { newCode: true }); if (!b.ok) throw new Error();
    expect(await eventForCode(a.settings.code)).toBeNull();
    expect(await eventForCode(b.settings.code)).toBe("ev1");
  });
  it("the door QR expires and only fits its own event", async () => {
    const now = 1.8e12, t = await doorToken("ev1", "ABC234", now);
    expect(await validDoor("ev1", "ABC234", t, now + 9 * MIN)).toBe(true);
    expect(await validDoor("ev1", "ABC234", t, now + 11 * MIN)).toBe(false);
    expect(await validDoor("ev2", "ABC234", t, now)).toBe(false);
    expect(await validDoor("ev1", "ABC234", t.replace(/.$/, c => c === "A" ? "B" : "A"), now)).toBe(false);
  });
});
