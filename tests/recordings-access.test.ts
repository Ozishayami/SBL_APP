import { expect, it, vi } from "vitest";

vi.mock("@/lib/appwrite", async orig => ({ ...(await orig<typeof import("@/lib/appwrite")>()), appwriteEnabled: () => false }));
const { createEvent, createSession, loadProgramme, updateEvent } = await import("@/lib/programme-store");
const { visibleToMembers } = await import("@/lib/recordings-store");

it("members only get linked, shown recordings of published events", async () => {
  const ev = await createEvent({ title: "Draft event" });
  if (!ev.ok) throw new Error(ev.error);
  const s = await createSession({ eventSlug: ev.value.slug, title: "Talk", start: "09:00", end: "10:00" });
  if (!s.ok) throw new Error(s.error);
  await loadProgramme(true);
  expect(visibleToMembers({ hidden: false, sessionId: s.value.id })).toBe(false);
  await updateEvent(ev.value.slug, { published: true });
  await loadProgramme(true);
  expect(visibleToMembers({ hidden: false, sessionId: s.value.id })).toBe(true);
  expect(visibleToMembers({ hidden: true, sessionId: s.value.id })).toBe(false);
  expect(visibleToMembers({ hidden: false, sessionId: null })).toBe(false);
});
