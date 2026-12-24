import { NextResponse, type NextRequest } from "next/server";
import { COOKIE, RECHECK_MS, cookieOptions, signSession, verifySession, type Session } from "@/lib/auth/session";

/**
 * Access rules
 * - Signed-in SBL members: the whole app.
 * - Organisers: the whole app plus /organiser and organiser APIs.
 * - Everyone else: only a session's Q&A link (/sessions/<id>/qa), joining an event with its code (/join) and the sign-in page.
 */
const PUBLIC_PAGES = [/^\/signin$/, /^\/join$/, /^\/sessions\/[^/]+\/qa$/];
const PUBLIC_API = [
  /^\/api\/auth\/(signin|signout)$/,
  /^\/api\/sessions\/[^/]+\/qa(\/.*)?$/,  // routes check organiser-only actions themselves
  /^\/api\/join$/,                         // needs the event's code
  /^\/api\/mux\/webhook$/,                 // verified by Mux signature
];
const STAFF_HOME = /^\/(profile|onboarding|welcome)?$/;
const ORGANISER = [/^\/organiser(\/.*)?$/, /^\/display(\/.*)?$/, /^\/api\/admin(\/.*)?$/];

export async function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const isApi = pathname.startsWith("/api/");
  let session = await verifySession(req.cookies.get(COOKIE)?.value);
  let refreshed: string | null = null;

  // Periodically confirm the account still exists, is active and hasn't been signed out.
  if (session && Date.now() - session.chk > RECHECK_MS) {
    const checked = await recheck(session);
    if (checked === "unavailable") { /* database unreachable: keep the session */ }
    else if (!checked) session = null;
    else { session = checked; refreshed = await signSession(checked); }
  }

  const done = (res: NextResponse) => {
    if (refreshed) res.cookies.set(COOKIE, refreshed, cookieOptions());
    else if (!session && req.cookies.get(COOKIE)) res.cookies.delete(COOKIE);
    return res;
  };

  // Let the request through. A cookie that no longer counts (account suspended, deleted or
  // password reset) is taken off it: route handlers only check the cookie's signature.
  const pass = () => {
    if (session || !req.cookies.has(COOKIE)) return NextResponse.next();
    const headers = new Headers(req.headers);
    const rest = req.cookies.getAll().filter(c => c.name !== COOKIE).map(c => `${c.name}=${encodeURIComponent(c.value)}`).join("; ");
    if (rest) headers.set("cookie", rest); else headers.delete("cookie");
    return NextResponse.next({ request: { headers } });
  };

  if (pathname === "/signin" && session) {
    return done(NextResponse.redirect(new URL(safeNext(req.nextUrl.searchParams.get("next")), req.url)));
  }
  if (PUBLIC_PAGES.some(r => r.test(pathname)) || PUBLIC_API.some(r => r.test(pathname))) return done(pass());

  // Scripts: /api/admin with a bearer token goes to the route, which checks ADMIN_TOKEN itself.
  if (!session && pathname.startsWith("/api/admin/") && /^Bearer\s+\S/i.test(req.headers.get("authorization") ?? "")) return done(pass());

  if (!session) {
    if (isApi) return done(NextResponse.json({ error: "Sign in required." }, { status: 401 }));
    const to = new URL("/signin", req.url);
    if (pathname !== "/") to.searchParams.set("next", pathname + search);
    return done(NextResponse.redirect(to));
  }

  // Staff accounts operate the platform; their home is the control room, not the attendee app.
  if (session.r === "organiser" && STAFF_HOME.test(pathname)) return done(NextResponse.redirect(new URL("/organiser", req.url)));

  if (ORGANISER.some(r => r.test(pathname)) && session.r !== "organiser") {
    if (isApi) return done(NextResponse.json({ error: "Organisers only." }, { status: 403 }));
    return done(NextResponse.redirect(new URL("/", req.url)));
  }
  return done(NextResponse.next());
}

/** Only same-site paths, to avoid open redirects. */
export function safeNext(next: string | null): string {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/";
}

type MemberRow = { active: boolean; role: Session["r"]; name: string; session_version: number };

async function recheck(s: Session): Promise<Session | null | "unavailable"> {
  const project = process.env.APPWRITE_PROJECT_ID, key = process.env.APPWRITE_API_KEY;
  if (!project || !key) return { ...s, chk: Date.now() }; // memory mode: nothing to check against
  const endpoint = (process.env.APPWRITE_ENDPOINT || "https://fra.cloud.appwrite.io/v1").replace(/\/$/, "");
  const db = process.env.APPWRITE_DATABASE_ID || "sbl";
  try {
    const res = await fetch(`${endpoint}/tablesdb/${db}/tables/members/rows/${encodeURIComponent(s.uid)}`, {
      headers: { "X-Appwrite-Project": project, "X-Appwrite-Key": key }, cache: "no-store",
    });
    if (res.status === 404) return null;
    if (!res.ok) return "unavailable";
    const row = await res.json() as MemberRow;
    if (!row.active || row.session_version !== s.v) return null;
    return { ...s, r: row.role, n: row.name, chk: Date.now() };
  } catch { return "unavailable"; }
}

export const config = {
  // Everything except Next internals and static files in /public.
  matcher: ["/((?!_next/|favicon\\.ico|icon|apple-icon|brand/|icons/|robots\\.txt|manifest\\.webmanifest|sw\\.js|offline\\.html).*)"],
};
