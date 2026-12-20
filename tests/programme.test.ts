import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/appwrite", async orig => ({ ...(await orig<typeof import("@/lib/appwrite")>()), appwriteEnabled: () => false }));
const store = await import("@/lib/programme-store");
const data = await import("@/lib/data");
const members = await import("@/lib/auth/members");

let speakerId = "", otherId = "";
beforeAll(async () => {
  const a = await members.createMember({ username: "ada.speaker", name: "Ada Okafor", role: "member", password: "longenough1" });
  const b = await members.createMember({ username: "ben.member", name: "Ben Member", role: "member", password: "longenough2" });
  if (!a.ok || !b.ok) throw new Error("setup");
  speakerId = a.member.id; otherId = b.member.id;
  await members.updateMember(speakerId, { profile: { title: "Partner", organization: "Okafor & Co", bio: "Arbitration." } });
});

describe("programme", () => {
  it("shows the sample programme until the first event exists", async () => {
    const p = await store.loadProgramme(true);
    expect(p.sample).toBe(true);
    expect(data.isSampleProgramme).toBe(true);
    expect(data.getSession("innovation")).toBeTruthy();
  });

  it("validates events and sessions", () => {
    expect(store.cleanEvent({ title: "" }).ok).toBe(false);
    const ev = store.cleanEvent({ title: "Annual Conference 2027", days: [{ label: "Day 1", date: "Mon 6" }, { label: "Day 2" }] });
    expect(ev.ok && ev.value.days.map(d => d.day)).toEqual([1, 2]);
    const e = { ...(ev.ok ? ev.value : ({} as never)), slug: "ac" };
    const ids = new Set(["m1"]);
    expect(store.cleanSession({ title: "X", start: "10:00", end: "09:00" }, e, ids).ok).toBe(false);
    expect(store.cleanSession({ title: "X", delivery: "external", meetingUrl: "http://zoom.us" }, e, ids).ok).toBe(false);
    const s = store.cleanSession({ title: "Panel", day: 9, speakerIds: ["m1", "ghost", "m1"], speakerRoles: { m1: "Moderator" } }, e, ids);
    expect(s.ok && { day: s.value.day, ids: s.value.speakerIds, roles: s.value.speakerRoles }).toEqual({ day: 2, ids: ["m1"], roles: { m1: "Moderator" } });
  });

  it("replaces the sample with real events, sessions and member speakers", async () => {
    const ev = await store.createEvent({ title: "SBL Annual Conference 2027", shortTitle: "Annual Conference", days: [{ label: "Day 1", date: "Mon 6" }] });
    expect(ev.ok).toBe(true);
    const slug = ev.ok ? ev.value.slug : "";
    expect(slug).toBe("annual-conference");
    const s = await store.createSession({ eventSlug: slug, title: "Arbitration in practice", start: "10:00", end: "11:00", speakerIds: [speakerId], speakerRoles: { [speakerId]: "Moderator" } });
    expect(s.ok).toBe(true);
    const p = await store.loadProgramme(true);
    expect(p.sample).toBe(false);
    expect(data.isSampleProgramme).toBe(false);
    expect(data.getSession("innovation")).toBeUndefined();
    expect(data.recordings).toEqual([]);
    const sid = s.ok ? s.value.id : "";
    expect(data.getSession(sid)?.speakerIds).toEqual([speakerId]);
    expect(data.getSpeaker(speakerId)).toMatchObject({ name: "Ada Okafor", role: "Partner", organization: "Okafor & Co", initials: "AO" });
    expect(data.getSpeaker(otherId)).toBeUndefined();
  });

  it("keeps uploaded slides hidden until an organiser makes them live", async () => {
    const sid = data.sessions[0].id;
    const f1 = await store.storePage(new Uint8Array([1, 2, 3]), "image/webp");
    const f2 = await store.storePage(new Uint8Array([4, 5, 6]), "image/jpeg");
    expect(store.validFileId(f1)).toBe(true);
    expect((await store.saveDeck(sid, "deck", [], speakerId)).ok).toBe(false);
    expect((await store.saveDeck(sid, "deck", [{ f: "../etc", w: 1, h: 1 }], speakerId)).ok).toBe(false);
    const saved = await store.saveDeck(sid, "My deck", [{ f: f1, w: 1920, h: 1080 }, { f: f2, w: 1920, h: 1080 }], speakerId);
    expect(saved.ok && saved.value.live).toBe(false);
    await store.loadProgramme(true);
    expect(data.getSession(sid)?.slides).toEqual([]);

    await store.setDeckLive(sid, true);
    await store.loadProgramme(true);
    expect(data.getSession(sid)?.slides.map(s => s.image)).toEqual([`/api/slides/${f1}`, `/api/slides/${f2}`]);

    // Replacing keeps it live and deletes the old page images.
    const f3 = await store.storePage(new Uint8Array([7]), "image/webp");
    const again = await store.saveDeck(sid, "v2", [{ f: f3, w: 1600, h: 900 }], speakerId);
    expect(again.ok && again.value.live).toBe(true);
    expect(await store.readPage(f1)).toBeNull();
    expect(await store.readPage(f3)).not.toBeNull();
  });

  it("hides speakers, slides and links from signed-out visitors", async () => {
    const p = store.publicProgramme(await store.loadProgramme(true));
    expect(p.speakers).toEqual([]);
    expect(p.sessions.every(s => !s.speakerIds.length && !s.slides.length && !s.meetingUrl)).toBe(true);
  });

  it("deleting an event removes its sessions and slides", async () => {
    const sid = data.sessions[0].id;
    const deck = await store.getDeck(sid);
    await store.deleteEvent("annual-conference");
    expect(await store.getDeck(sid)).toBeNull();
    expect(await store.readPage(deck!.pages[0].f)).toBeNull();
    expect((await store.loadProgramme(true)).sample).toBe(true);
  });
});
