import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/appwrite", async orig => ({ ...(await orig<typeof import("@/lib/appwrite")>()), appwriteEnabled: () => false }));
const store = await import("@/lib/programme-store");
const data = await import("@/lib/data");

describe("event-only speakers", () => {
  it("validates a guest", () => {
    expect(store.cleanGuest({ name: "" }, "g0123456789").ok).toBe(false);
    expect(store.cleanGuest({ name: "A" }, "bad").ok).toBe(false);
    expect(store.cleanGuest({ name: "A", linkedin: "https://example.com/x" }, "g0123456789").ok).toBe(false);
    const g = store.cleanGuest({ name: "  Ngozi Adeyemi SAN ", title: "Partner", linkedin: "linkedin.com/in/ngozi", photo: "nope" }, "g0123456789");
    expect(g.ok && g.value).toEqual({ id: "g0123456789", name: "Ngozi Adeyemi SAN", title: "Partner", organization: "", bio: "", linkedin: "https://linkedin.com/in/ngozi" });
  });

  it("adds guests to one event, its sessions and the speaker list", async () => {
    const ev = await store.createEvent({ title: "Guest Test Event", days: [{ label: "Day 1" }] });
    const other = await store.createEvent({ title: "Another Event", days: [{ label: "Day 1" }] });
    if (!ev.ok || !other.ok) throw new Error("setup");
    await store.updateEvent(ev.value.slug, { published: true });
    const s = await store.createSession({ eventSlug: ev.value.slug, title: "Panel" });
    if (!s.ok) throw new Error("setup");

    const g = await store.saveGuest(ev.value.slug, { name: "Ngozi Adeyemi", organization: "Adeyemi & Co", sessionId: s.value.id, role: "Moderator" });
    expect(g.ok).toBe(true);
    const gid = g.ok ? g.value.id : "";
    await store.loadProgramme(true);
    const sp = data.getSpeaker(gid);
    expect(sp).toMatchObject({ name: "Ngozi Adeyemi", organization: "Adeyemi & Co", guest: true });
    const sess = data.getSession(s.value.id)!;
    expect(sess.speakerIds).toEqual([gid]);
    expect(sess.speakerRoles?.[gid]).toBe("Moderator");

    // A guest belongs to one event: another event's session can't use them.
    const o = await store.createSession({ eventSlug: other.value.slug, title: "Elsewhere", speakerIds: [gid] });
    expect(o.ok && o.value.speakerIds).toEqual([]);

    // Editing keeps the id; editing an unknown id fails.
    const e = await store.saveGuest(ev.value.slug, { id: gid, name: "Ngozi Adeyemi SAN" });
    expect(e.ok && e.value.id).toBe(gid);
    expect((await store.saveGuest(ev.value.slug, { id: "g9999999999", name: "X" })).ok).toBe(false);

    // Members only see guests who are on a session.
    const lone = await store.saveGuest(ev.value.slug, { name: "Unassigned Person" });
    const p = await store.loadProgramme(true);
    const ids = (q: typeof p) => q.speakers.map(x => x.id);
    expect(ids(store.forViewer(p, true))).toContain(lone.ok ? lone.value.id : "");
    expect(ids(store.forViewer(p, false))).not.toContain(lone.ok ? lone.value.id : "");
    expect(ids(store.forViewer(p, false))).toContain(gid);

    // Removing the guest takes them off the session.
    await store.deleteGuest(ev.value.slug, gid);
    await store.loadProgramme(true);
    expect(data.getSpeaker(gid)).toBeUndefined();
    expect(data.getSession(s.value.id)!.speakerIds).toEqual([]);
  });
});

describe("banners and pictures", () => {
  it("keeps a valid banner id and drops anything else", () => {
    const ok = store.cleanEvent({ title: "T", banner: "p" + "a".repeat(24) });
    expect(ok.ok && ok.value.banner).toBe("p" + "a".repeat(24));
    const bad = store.cleanEvent({ title: "T", banner: "../etc/passwd" });
    expect(bad.ok && "banner" in bad.value).toBe(false);
  });

  it("puts a member's picture on their speaker card", async () => {
    const members = await import("@/lib/auth/members");
    const m = await members.createMember({ username: "pic.member", name: "Pic Member", role: "member", password: "longenough1" });
    if (!m.ok) throw new Error("setup");
    await members.updateMember(m.member.id, { profile: { photo: "p" + "b".repeat(24) } });
    const sp = store.speakerFromMember((await members.getMember(m.member.id))!);
    expect(sp.photo).toBe("/api/slides/p" + "b".repeat(24));
    await members.updateMember(m.member.id, { profile: { photo: "not-an-id" } });
    expect((await members.getMember(m.member.id))!.profile.photo).toBeUndefined();
  });
});

describe("durations", () => {
  it("never shows 60 minutes", async () => {
    const { fmtDuration } = await import("@/lib/dates");
    expect([fmtDuration(7173), fmtDuration(3600), fmtDuration(3900), fmtDuration(20), fmtDuration(2700)]).toEqual(["2 h", "1 h", "1 h 5 min", "1 min", "45 min"]);
  });
});
