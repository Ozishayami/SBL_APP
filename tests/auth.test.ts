import { beforeAll, describe, expect, it } from "vitest";
import { cookieFrom, COOKIE, signSession, verifySession } from "../lib/auth/session";
import { authenticate, checkPassword, createMember, generatePassword, hashPassword, listMembers, updateMember, validUsername } from "../lib/auth/members";
import { safeNext } from "../middleware";

beforeAll(() => {
  process.env.SESSION_SECRET = "test-secret-for-unit-tests";
  delete process.env.APPWRITE_PROJECT_ID; delete process.env.APPWRITE_API_KEY; // memory store
});

describe("session cookie", () => {
  const base = { uid: "h1", u: "ada", n: "Ada", r: "member" as const, v: 1 };
  it("round-trips", async () => {
    const s = await verifySession(await signSession(base));
    expect(s?.u).toBe("ada"); expect(s?.r).toBe("member");
  });
  it("rejects tampering", async () => {
    const c = await signSession(base);
    const [body, sig] = c.split(".");
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, "base64url").toString()), r: "organiser" })).toString("base64url");
    expect(await verifySession(`${forged}.${sig}`)).toBeNull();
    expect(await verifySession(c.slice(0, -2) + "xx")).toBeNull();
    expect(await verifySession("garbage")).toBeNull();
  });
  it("treats a malformed cookie as signed out", () => {
    expect(cookieFrom(new Request("https://x.test", { headers: { cookie: `${COOKIE}=%E0%A4%A` } }))).toBeUndefined();
  });
  it("rejects expired sessions", async () => {
    expect(await verifySession(await signSession({ ...base, exp: Date.now() - 1 }))).toBeNull();
  });
  it("rejects a cookie signed with another secret", async () => {
    const c = await signSession(base);
    process.env.SESSION_SECRET = "other";
    expect(await verifySession(c)).toBeNull();
    process.env.SESSION_SECRET = "test-secret-for-unit-tests";
  });
});

describe("passwords and accounts", () => {
  it("hashes and checks passwords", async () => {
    const h = await hashPassword("correct horse");
    expect(h.startsWith("scrypt$")).toBe(true);
    expect(h).not.toContain("correct horse");
    expect(await checkPassword("correct horse", h)).toBe(true);
    expect(await checkPassword("wrong", h)).toBe(false);
  });
  it("generates readable passwords", () => {
    expect(generatePassword()).toMatch(/^[a-z]+-[a-z]+-\d{4}$/);
  });
  it("validates usernames", () => {
    expect(validUsername("ada.obi")).toBe(true);
    expect(validUsername("a")).toBe(false);
    expect(validUsername("has space")).toBe(false);
  });
  it("creates, authenticates, suspends", async () => {
    const r = await createMember({ username: "Ada.Obi", name: "Ada Obi", role: "member", password: "longenough1" });
    expect(r.ok).toBe(true);
    expect((await createMember({ username: "ada.obi", name: "X", role: "member", password: "longenough1" })).ok).toBe(false);
    expect(await authenticate("ADA.OBI ", "longenough1")).toBeTruthy();
    expect(await authenticate("ada.obi", "nope")).toBeNull();
    expect(await authenticate("nobody", "longenough1")).toBeNull();
    const id = r.ok ? r.member.id : "";
    const u = await updateMember(id, { active: false });
    expect(u.ok && u.member.sessionVersion).toBe(2);
    expect(await authenticate("ada.obi", "longenough1")).toBeNull();
    expect((await listMembers()).length).toBe(1);
  });
  it("refuses short passwords", async () => {
    expect((await createMember({ username: "short.pw", name: "S", role: "member", password: "123" })).ok).toBe(false);
  });
});

describe("sign-in redirect", () => {
  it("only allows same-site paths", () => {
    expect(safeNext("/recordings")).toBe("/recordings");
    expect(safeNext("//evil.com")).toBe("/");
    expect(safeNext("https://evil.com")).toBe("/");
    expect(safeNext("/\\evil.com")).toBe("/");
    expect(safeNext(null)).toBe("/");
  });
});
