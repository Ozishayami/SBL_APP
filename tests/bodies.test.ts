import { expect, it, vi } from "vitest";
import type { SblEvent, Session } from "@/lib/data";
import { bodyOf, ownerLabel } from "@/lib/bodies";
import { library, topicFrom, topicId, topicsIn, upcomingEvents } from "@/lib/library";
import { PRACTICE_AREAS } from "@/lib/practice-areas";

vi.mock("@/lib/appwrite", async orig => ({ ...(await orig<typeof import("@/lib/appwrite")>()), appwriteEnabled: () => false }));
const { cleanEvent, cleanSession } = await import("@/lib/programme-store");

const ev = (slug: string, x: Partial<SblEvent> = {}) => ({ slug, status: "ended", days: [{ day: 1, label: "", date: "", iso: "2026-01-01" }], ...x }) as SblEvent;
const ses = (id: string, eventSlug: string, x: Partial<Session> = {}) => ({ id, eventSlug, slides: [], ...x }) as unknown as Session;

it("treats events saved before bodies existed as SBL's", () => {
  expect(bodyOf({}).id).toBe("sbl");
  expect(ownerLabel({ body: "branches", branch: "Lagos" })).toBe("Lagos Branch");
});
it("checks the body and asks branches for a name", () => {
  const c = (b: object) => cleanEvent({ title: "Law Week", ...b });
  expect(c({})).toMatchObject({ ok: true, value: { body: "sbl" } });
  expect(c({ body: "nope" }).ok).toBe(false);
  expect(c({ body: "branches" }).ok).toBe(false);
  expect(c({ body: "branches", branch: "Ikeja Branch" })).toMatchObject({ ok: true, value: { branch: "Ikeja" } });
  const moved = c({ body: "slp", branch: "Ikeja" });
  expect(moved.ok && moved.value.branch).toBeUndefined();
});
it("keeps only known areas of law on a session", () => {
  const r = cleanSession({ title: "T", areas: ["Tax", "Nonsense", "Tax"] }, ev("a"), new Set());
  expect(r).toMatchObject({ ok: true, value: { areas: ["Tax"] } });
});
it("every topic has its own address", () => {
  for (const a of PRACTICE_AREAS) expect(topicFrom(topicId(a))).toBe(a);
});
it("filters by body and topic, newest first, without drafts", () => {
  const slide = [{ id: "p", title: "", body: "", highlights: [] }];
  const events = [ev("old"), ev("new", { body: "slp", days: [{ day: 1, label: "", date: "", iso: "2026-06-01" }] }), ev("draft", { published: false })];
  const sessions = [ses("a", "old", { slides: slide, areas: ["Tax"] }), ses("b", "new", { slides: slide }), ses("c", "draft", { slides: slide, areas: ["Tax"] })];
  expect(library(events, sessions).decks.map(s => s.id)).toEqual(["b", "a"]);
  expect(library(events, sessions, { body: "slp" }).events.map(e => e.slug)).toEqual(["new"]);
  expect(library(events, sessions, { topic: "Tax" }).events.map(e => e.slug)).toEqual(["old"]);
  expect(topicsIn(events, sessions)).toEqual([{ area: "Tax", count: 1 }]);
});
it("lists what is still to come, soonest first", () => {
  const at = (slug: string, iso?: string, x = {}) => ev(slug, { status: "upcoming", days: [{ day: 1, label: "", date: "", iso }], ...x });
  expect(upcomingEvents([at("undated"), at("late", "2027-02-01"), at("past", "2026-01-01"), at("soon", "2027-01-01"), at("draft", "2027-01-01", { published: false })], "2026-12-22").map(e => e.slug)).toEqual(["soon", "late", "undated"]);
});
