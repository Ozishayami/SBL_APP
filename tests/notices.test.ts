import { expect, it, vi } from "vitest";

vi.mock("@/lib/appwrite", async orig => ({ ...(await orig<typeof import("@/lib/appwrite")>()), appwriteEnabled: () => false }));
let recs: object[] = [];
vi.mock("@/lib/recordings-store", async orig => ({ ...(await orig<typeof import("@/lib/recordings-store")>()), listRecordings: async () => recs }));
const { allNotices, markSeen, noticesFor } = await import("@/lib/notices");
const { createEvent, createSession, updateEvent } = await import("@/lib/programme-store");
const rec = (sessionId: string | null, x = {}) => ({ id: "rec1", sessionId, title: null, status: "ready", hidden: false, transcriptStatus: "pending", ...x });
const labels = async (now: number) => (await allNotices(now)).map(n => `${n.at} ${n.body} ${n.label}`);

it("announces nothing that was there before the log began", () => {
  expect(markSeen(null, ["e:a"], 5)).toEqual({ log: { "e:a": 0 }, changed: true });
  expect(markSeen({ "e:a": 0 }, ["e:a", "e:b"], 7)).toEqual({ log: { "e:a": 0, "e:b": 7 }, changed: true });
  expect(markSeen({ "e:a": 0 }, [], 7)).toEqual({ log: { "e:a": 0 }, changed: false });
});
it("announces an event, its recording and its transcript when members can first see each", async () => {
  const old = await createEvent({ title: "Old", published: true });
  expect(await labels(100)).toEqual([]);
  const made = await createEvent({ title: "Law Week", body: "slp" });
  if (!made.ok || !old.ok) throw new Error();
  const slug = made.value.slug;
  const s = await createSession({ eventSlug: slug, title: "Tax" });
  if (!s.ok) throw new Error();
  recs = [rec(s.value.id)];
  expect(await labels(200)).toEqual([]); // still a draft
  await updateEvent(slug, { published: true });
  expect(await labels(300)).toEqual(["300 slp New event", "300 slp New recording"]);
  recs = [rec(s.value.id, { transcriptStatus: "ready" })];
  expect(await labels(400)).toEqual(["300 slp New event", "300 slp New recording", "400 slp Transcript available"]);
  recs = [rec(s.value.id, { transcriptStatus: "ready" }), rec(s.value.id, { id: "rec2", transcriptStatus: "ready" }), rec(null, { id: "rec3" })];
  expect((await labels(500)).filter(l => l.startsWith("500"))).toEqual(["500 slp New recording with transcript"]); // one notice, and none for an unlinked recording
  await updateEvent(slug, { published: false });
  expect(await labels(600)).toEqual([]);
  await updateEvent(slug, { published: true });
  expect((await labels(700)).some(l => l.startsWith("700"))).toBe(false); // not announced twice
});
it("shows a member only bodies they follow, from when they followed, unread until opened", () => {
  const n = (id: string, body: string, at: number) => ({ id, body, at, kind: "event" as const, label: "", title: "", eventSlug: "", href: "" });
  const all = [n("a", "sbl", 10), n("b", "sbl", 30), n("c", "ylf", 40), n("d", "sbl", 50)];
  expect(noticesFor(all, {})).toEqual([]);
  expect(noticesFor(all, { following: ["sbl"], followSince: { sbl: 20 }, noticesSeenMs: 30 }).map(x => [x.id, x.unread])).toEqual([["d", true], ["b", false]]);
});
