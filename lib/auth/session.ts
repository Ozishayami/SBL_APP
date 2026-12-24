/**
 * Signed session cookie. Runs in middleware (edge) and route handlers, so it
 * only uses Web Crypto. Never import this into client components.
 *
 * Cookie value: base64url(JSON payload) + "." + base64url(HMAC-SHA256).
 * The payload says who is signed in and their role; it is not encrypted, so it
 * holds nothing secret. Middleware re-checks the account against the database
 * every RECHECK_MS, so removing a member or changing their password signs them
 * out within that time.
 */
export type Role = "member" | "organiser";
export type Session = {
  uid: string;     // members row id
  u: string;       // username
  n: string;       // display name
  r: Role;
  v: number;       // session_version at sign-in; bumped to sign a member out everywhere
  chk: number;     // last database check (ms)
  exp: number;     // expiry (ms)
};

export const COOKIE = "sbl_session";
export const MAX_AGE_S = 30 * 24 * 3600;
export const RECHECK_MS = 10 * 60 * 1000;

const enc = new TextEncoder();
const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));

/**
 * SESSION_SECRET signs cookies. If it is not set, a key derived from
 * APPWRITE_API_KEY is used (also server-only), so a deployment that already has
 * Appwrite keys works; set SESSION_SECRET to be able to rotate it separately.
 */
function secret(): string | null {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  if (process.env.APPWRITE_API_KEY) return "derived-from-appwrite-key:" + process.env.APPWRITE_API_KEY;
  return null;
}

async function hmac(data: string): Promise<Uint8Array> {
  const s = secret();
  if (!s) throw new Error("SESSION_SECRET is not set");
  const key = await crypto.subtle.importKey("raw", enc.encode(s), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
}

export const authConfigured = () => secret() !== null;

export async function signSession(s: Omit<Session, "exp" | "chk"> & { exp?: number; chk?: number }): Promise<string> {
  const now = Date.now();
  const full: Session = { ...s, chk: s.chk ?? now, exp: s.exp ?? now + MAX_AGE_S * 1000 };
  const body = b64url(enc.encode(JSON.stringify(full)));
  return `${body}.${b64url(await hmac(body))}`;
}

export async function verifySession(value: string | undefined | null): Promise<Session | null> {
  if (!value || !authConfigured()) return null;
  const [body, sig] = value.split(".");
  if (!body || !sig) return null;
  try {
    const expected = await hmac(body);
    const given = fromB64url(sig);
    if (given.length !== expected.length) return null;
    let diff = 0;
    for (let i = 0; i < given.length; i++) diff |= given[i] ^ expected[i];
    if (diff) return null;
    const s = JSON.parse(new TextDecoder().decode(fromB64url(body))) as Session;
    if (!s || typeof s.exp !== "number" || s.exp < Date.now()) return null;
    if (s.r !== "member" && s.r !== "organiser") return null;
    return s;
  } catch { return null; }
}

/** Read the session from a request's Cookie header. */
export function cookieFrom(req: Request): string | undefined {
  const raw = req.headers.get("cookie") ?? "";
  for (const part of raw.split(/;\s*/)) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i) === COOKIE) {
      try { return decodeURIComponent(part.slice(i + 1)); } catch { return undefined; } // malformed: treat as signed out
    }
  }
  return undefined;
}

export const sessionFrom = (req: Request) => verifySession(cookieFrom(req));

export const cookieOptions = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: MAX_AGE_S,
});

/** Short signature for values handed out in links (the door QR). */
export const shortSign = async (data: string) => b64url((await hmac("link|" + data)).slice(0, 12));
