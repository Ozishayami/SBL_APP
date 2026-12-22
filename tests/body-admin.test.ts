import { beforeAll, expect, it, vi } from "vitest";
import { BUILT_IN_BODIES, bodyImage, bodyOf } from "@/lib/bodies";
import { allTopics } from "@/lib/library";
import { PRACTICE_AREAS } from "@/lib/practice-areas";

vi.mock("@/lib/appwrite", async orig => ({ ...(await orig<typeof import("@/lib/appwrite")>()), appwriteEnabled: () => false }));
const store = await import("@/lib/programme-store");
const { createEvent, deleteBody, deleteEvent, loadBodies, loadProgramme, publicProgramme, readPage, saveBody, storePage } = store;
const img = () => storePage(new Uint8Array([1]), "image/png");
let photo = "", logo = "";
beforeAll(async () => { photo = await img(); logo = await img(); });

it("starts with the built-in list, and SBL has its logo", async () => {
  expect(await loadBodies()).toEqual(BUILT_IN_BODIES);
  expect(bodyImage(bodyOf({}))).toBe("/brand/sbl-mark.png");
});
it("gives every built-in body a line and an about that fit the form", () => {
  for (const b of BUILT_IN_BODIES) { expect(b.tagline!.length).toBeLessThanOrEqual(120); expect(b.about.length).toBeGreaterThan(200); expect(b.about.length).toBeLessThanOrEqual(3000); }
});
it("creates a body that events can then use", async () => {
  expect((await createEvent({ title: "Too early", body: "aba" })).ok).toBe(false);
  const r = await saveBody(null, { name: "Aba Branch", short: "Aba", tagline: "Law weeks in Aba.", about: "Law in Aba." });
  expect(r).toEqual({ ok: true, value: { id: "aba", short: "Aba", name: "Aba Branch", tagline: "Law weeks in Aba.", about: "Law in Aba." } });
  const v = (await loadProgramme(true)).v;
  const ev = await createEvent({ title: "Aba Law Week", body: "aba" });
  expect(ev).toMatchObject({ ok: true, value: { body: "aba" } });
  expect((await deleteBody("aba")).ok).toBe(false); // has an event
  if (ev.ok) await deleteEvent(ev.value.slug);
  expect((await loadProgramme(true)).v).toBe(v);
});
it("edits a profile, keeps its id, and phones see the change", async () => {
  const before = (await loadProgramme(true)).v;
  const r = await saveBody("slp", { name: "Legal Practice", id: "hacked", image: logo, directors: [{ name: "A. Person", role: "Chair", photo }, { name: " ", role: "" }] });
  expect(r).toMatchObject({ ok: true, value: { id: "slp", short: "SLP", image: logo, directors: [{ name: "A. Person", role: "Chair", photo }] } });
  const p = await loadProgramme(true);
  expect(p.v).not.toBe(before);
  expect(p.bodies.map(b => b.id).slice(0, 3)).toEqual(["nba", "sbl", "slp"]);
  expect(JSON.stringify(publicProgramme(p).bodies)).not.toMatch(/A\. Person|p[0-9a-f]{24}/); // signed-out visitors
  await saveBody("slp", { directors: [] });
  expect(await readPage(photo)).toBeNull(); // the old photo is cleaned up
  expect(await readPage(logo)).not.toBeNull();
});
it("rejects missing names, duplicates, unknown bodies and bad image ids", async () => {
  expect((await saveBody(null, { name: "", short: "X" })).ok).toBe(false);
  expect((await saveBody(null, { name: "X" })).ok).toBe(false);
  expect((await saveBody(null, { name: "Other", short: "sbl" })).ok).toBe(false);
  expect((await saveBody("zzz", { name: "X", short: "X" })).ok).toBe(false);
  expect((await saveBody("ylf", { directors: [{ role: "Chair" }] })).ok).toBe(false);
  const r = await saveBody("ylf", { image: "https://evil.example/x.png" });
  expect(r.ok && r.value.image).toBeUndefined();
});
it("never uses the address of the New body form, and deletes only bodies that may go", async () => {
  const r = await saveBody(null, { name: "New Bar", short: "New" });
  expect(r.ok && r.value.id).toMatch(/^new-[0-9a-f]{4}$/);
  if (r.ok) expect((await deleteBody(r.value.id)).ok).toBe(true);
  expect((await deleteBody("sbl")).ok).toBe(false);
});
it("lists every topic, used ones first", () => {
  const all = allTopics([{ slug: "a", status: "ended", days: [] }] as never, [{ id: "s", eventSlug: "a", slides: [], areas: ["Tax"] }] as never);
  expect(all[0]).toBe("Tax");
  expect([...all].sort()).toEqual([...PRACTICE_AREAS].sort());
});
