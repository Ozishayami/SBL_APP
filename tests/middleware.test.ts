import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { COOKIE, signSession } from "@/lib/auth/session";
import { middleware } from "@/middleware";

/** What the route handler would receive after the middleware let the request through. */
const forwardedCookie = (res: Response, req: NextRequest) => {
  const names = res.headers.get("x-middleware-override-headers");
  if (!names) return req.headers.get("cookie"); // request passed on unchanged
  return names.split(",").includes("cookie") ? res.headers.get("x-middleware-request-cookie") : null;
};

describe("a revoked organiser session", () => {
  beforeEach(() => {
    process.env.SESSION_SECRET = "test-secret-test-secret-test-secret";
    process.env.APPWRITE_PROJECT_ID = "p"; process.env.APPWRITE_API_KEY = "k";
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ active: false, role: "organiser", name: "X", session_version: 1 })));
  });
  afterEach(() => { vi.unstubAllGlobals(); delete process.env.APPWRITE_PROJECT_ID; delete process.env.APPWRITE_API_KEY; });

  const request = async (path: string, headers: Record<string, string> = {}) => {
    const token = await signSession({ uid: "u1", u: "x", n: "X", r: "organiser", v: 1, chk: 0 });
    return new NextRequest(`https://app.test${path}`, { headers: { cookie: `other=1; ${COOKIE}=${token}`, ...headers } });
  };

  it("never reaches a route that is open to everyone", async () => {
    const req = await request("/api/sessions/s1/qa/q1");
    const res = await middleware(req);
    expect(forwardedCookie(res, req)).toBe("other=1");
  });
  it("never reaches an admin route behind a made-up bearer token", async () => {
    const req = await request("/api/admin/members", { authorization: "Bearer nonsense" });
    const res = await middleware(req);
    expect(forwardedCookie(res, req) ?? "").not.toContain(COOKIE);
  });
});
