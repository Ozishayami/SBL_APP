import { expect, it, vi } from "vitest";
import { cleanProfile, createMember, getMember } from "@/lib/auth/members";

let uid = "";
vi.mock("@/lib/appwrite", async orig => ({ ...(await orig<typeof import("@/lib/appwrite")>()), appwriteEnabled: () => false }));
vi.mock("@/lib/auth/session", async orig => ({ ...(await orig<typeof import("@/lib/auth/session")>()), sessionFrom: async () => uid ? { uid, r: "member" } : null }));
const { GET, PUT } = await import("@/app/api/me/following/route");
const { PUT: PUT_ME } = await import("@/app/api/me/route");
const req = (body?: unknown) => new Request("http://localhost/api/me/following", body ? { method: "PUT", body: JSON.stringify(body), headers: { "Content-Type": "application/json", origin: "http://localhost", host: "localhost" } } : undefined);
const call = async (h: typeof PUT, body?: unknown) => { const r = await h(req(body)); return { status: r.status, data: await r.json() }; };

it("follows and unfollows bodies on the member's own account", async () => {
  expect((await call(GET)).status).toBe(401);
  expect((await call(PUT, { id: "sbl", on: true })).status).toBe(401);
  const m = await createMember({ username: "fol.low", name: "Fol Low", role: "member", password: "longenough1" });
  uid = m.ok ? m.member.id : "";
  await call(PUT, { id: "sbl", on: true });
  await call(PUT, { id: "sbl", on: true }); // twice counts once
  expect((await call(PUT, { id: "ylf", on: true })).data.following).toEqual(["sbl", "ylf"]);
  expect((await call(PUT, { id: "nope", on: true })).status).toBe(400);
  await PUT_ME(req({ profile: { title: "Partner", following: ["x"] } })); // editing the profile leaves follows alone
  expect((await getMember(uid))!.profile).toMatchObject({ title: "Partner", following: ["sbl", "ylf"] });
  await call(PUT, { id: "sbl", on: false });
  await call(PUT, { id: "ylf", on: false });
  expect((await call(GET)).data.following).toEqual([]);
});
it("keeps only well-formed ids", () => {
  expect(cleanProfile({ following: ["sbl", "sbl", "<x>", 3] })).toEqual({ following: ["sbl"], followSince: { sbl: 0 } });
});
