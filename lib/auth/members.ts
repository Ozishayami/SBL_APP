import { PRACTICE_AREAS } from "@/lib/practice-areas";
import "server-only";
import { randomBytes, randomInt, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { appwriteEnabled, createRow, deleteRow, getRow, isConflict, listRows, rowId, updateRow, type Row } from "@/lib/appwrite";
import type { Role } from "./session";

/**
 * Member accounts (username + password) until the SBL member database is
 * integrated. Stored in the Appwrite "members" table; passwords are scrypt
 * hashes, never stored or returned in plain text.
 */
const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number, opts: object) => Promise<Buffer>;
const N = 16384, R = 8, P = 1, LEN = 32;

export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(pw, salt, LEN, { N, r: R, p: P });
  return `scrypt$${N}$${R}$${P}$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export async function checkPassword(pw: string, stored: string): Promise<boolean> {
  const [alg, n, r, p, salt, hash] = stored.split("$");
  if (alg !== "scrypt" || !salt || !hash) return false;
  const want = Buffer.from(hash, "base64");
  const got = await scrypt(pw, Buffer.from(salt, "base64"), want.length, { N: Number(n), r: Number(r), p: Number(p) });
  return got.length === want.length && timingSafeEqual(got, want);
}

/** Readable generated password, e.g. "kite-river-4827". */
const WORDS = "amber anchor atlas beacon cedar coral delta ember falcon harbor island jasper kite lagoon maple meadow nova onyx orbit pebble quartz raven river sable summit tango tide velvet willow zephyr".split(" ");
export const generatePassword = () => `${WORDS[randomInt(WORDS.length)]}-${WORDS[randomInt(WORDS.length)]}-${randomInt(1000, 10000)}`;

/** A member's profile, filled in at onboarding (and editable later).
 *  Public to other members when the member speaks: title, organization, bio.
 *  Seen only by the member and organisers: email, phone. */
export type Profile = {
  title?: string; organization?: string; bio?: string;
  practiceAreas?: string[]; yearOfCall?: number; city?: string;
  email?: string; phone?: string; linkedin?: string;
  callNumber?: string; // Supreme Court enrolment number, seen only by the member and organisers (set when joining an event only)
  following?: string[]; // ids of the NBA bodies they follow (set by /api/me/following only)
  followSince?: Record<string, number>; // when they followed each one: only later news is theirs
  noticesSeenMs?: number; // newest notice they have opened (set by /api/me/notices only)
  completedMs?: number; // onboarding finished (set by the server)
  photo?: string;       // stored image id of the profile picture (set by the photo routes only)
};
export type Member = { id: string; username: string; name: string; role: Role; active: boolean; createdAt: number; sessionVersion: number; profile: Profile };

const AREA_SET = new Set<string>(PRACTICE_AREAS);
export { PRACTICE_AREAS };

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RE = /^\+?[0-9 ()-]{7,20}$/;
const LINKEDIN_RE = /^https:\/\/([a-z]{2,3}\.)?linkedin\.com\/[A-Za-z0-9\-_%/.]+$/;

export function cleanProfile(p: unknown): Profile {
  const o = (p && typeof p === "object" ? p : {}) as Record<string, unknown>;
  const str = (v: unknown, n: number) => typeof v === "string" && v.trim() ? v.trim().slice(0, n) : undefined;
  const match = (v: unknown, re: RegExp, n: number) => { const t = str(v, n); return t && re.test(t) ? t : undefined; };
  const year = typeof o.yearOfCall === "number" && Number.isInteger(o.yearOfCall) && o.yearOfCall >= 1950 && o.yearOfCall <= new Date().getFullYear() ? o.yearOfCall : undefined;
  const areas = Array.isArray(o.practiceAreas) ? [...new Set(o.practiceAreas.filter((a): a is string => typeof a === "string" && AREA_SET.has(a)))].slice(0, 8) : [];
  let linkedin = str(o.linkedin, 200);
  if (linkedin && !/^https?:\/\//.test(linkedin)) linkedin = "https://" + linkedin;
  linkedin = linkedin?.replace(/^http:/, "https:");
  const out: Profile = {
    title: str(o.title, 120), organization: str(o.organization, 160), bio: str(o.bio, 2000),
    practiceAreas: areas.length ? areas : undefined, yearOfCall: year, city: str(o.city, 80),
    email: match(o.email, EMAIL_RE, 160)?.toLowerCase(), phone: match(o.phone, PHONE_RE, 20),
    linkedin: linkedin && LINKEDIN_RE.test(linkedin) ? linkedin : undefined,
    completedMs: typeof o.completedMs === "number" && o.completedMs > 0 ? o.completedMs : undefined,
    callNumber: match(o.callNumber, /^[A-Z0-9]{4,20}$/, 20),
    photo: typeof o.photo === "string" && /^p[0-9a-f]{24}$/.test(o.photo) ? o.photo : undefined,
  };
  const following = Array.isArray(o.following) ? [...new Set(o.following.filter((x): x is string => typeof x === "string" && /^[a-z0-9][a-z0-9-]{0,19}$/.test(x)))].slice(0, 60) : [];
  if (following.length) {
    out.following = following;
    const at = (o.followSince && typeof o.followSince === "object" ? o.followSince : {}) as Record<string, unknown>;
    out.followSince = Object.fromEntries(following.map(id => [id, typeof at[id] === "number" ? at[id] as number : 0]));
  }
  if (typeof o.noticesSeenMs === "number" && o.noticesSeenMs > 0) out.noticesSeenMs = o.noticesSeenMs;
  for (const k of Object.keys(out) as (keyof Profile)[]) if (out[k] === undefined) delete out[k];
  return out;
}

/** Which submitted contact fields were rejected (so the form can say so). */
export function invalidContact(p: Record<string, unknown>): string | null {
  const t = (v: unknown) => typeof v === "string" ? v.trim() : "";
  if (t(p.email) && !EMAIL_RE.test(t(p.email))) return "That email address doesn't look right.";
  if (t(p.phone) && !PHONE_RE.test(t(p.phone))) return "Phone: digits only, with an optional + and spaces.";
  if (t(p.linkedin)) { const l = /^https?:\/\//.test(t(p.linkedin)) ? t(p.linkedin).replace(/^http:/, "https:") : "https://" + t(p.linkedin); if (!LINKEDIN_RE.test(l)) return "LinkedIn: paste your profile link, e.g. linkedin.com/in/your-name."; }
  return null;
}
const parseProfile = (s: unknown): Profile => { try { return typeof s === "string" ? cleanProfile(JSON.parse(s)) : {}; } catch { return {}; } };
type MemberRow = Row & { username: string; name: string; role: Role; password_hash: string; active: boolean; created_at: number; session_version: number; profile?: string | null };

export const normaliseUsername = (u: string) => u.trim().toLowerCase();
export const validUsername = (u: string) => /^[a-z0-9][a-z0-9._-]{2,39}$/.test(u);
export const MIN_PASSWORD = 8;

const TABLE = "members";
const idFor = (username: string) => rowId("member", normaliseUsername(username));
const toMember = (r: MemberRow): Member => ({ id: r.$id, username: r.username, name: r.name, role: r.role, active: r.active, createdAt: r.created_at, sessionVersion: r.session_version, profile: parseProfile(r.profile) });

// Server memory fallback when Appwrite isn't configured (local development only).
const mem = new Map<string, MemberRow>();

async function rowById(id: string): Promise<MemberRow | null> {
  return appwriteEnabled() ? getRow<MemberRow>(TABLE, id) : mem.get(id) ?? null;
}

export const getMember = async (id: string) => { const r = await rowById(id); return r ? toMember(r) : null; };

/** Check a username/password. Returns the member only if active and the password matches. */
export async function authenticate(username: string, password: string): Promise<Member | null> {
  const row = await rowById(idFor(username));
  // Hash anyway when the user doesn't exist, so timing doesn't reveal valid usernames.
  if (!row) { await checkPassword(password, DUMMY); return null; }
  const ok = await checkPassword(password, row.password_hash);
  return ok && row.active ? toMember(row) : null;
}
const DUMMY = "scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=";

export async function listMembers(): Promise<Member[]> {
  const rows = appwriteEnabled() ? await listRows<MemberRow>(TABLE, []) : [...mem.values()];
  return rows.map(toMember).sort((a, b) => a.name.localeCompare(b.name));
}

export type CreateResult = { ok: true; member: Member } | { ok: false; error: string; status: number };

export async function createMember(input: { username: string; name: string; role: Role; password: string }): Promise<CreateResult> {
  const username = normaliseUsername(input.username);
  const name = input.name.trim().slice(0, 120);
  if (!validUsername(username)) return { ok: false, status: 400, error: "Username: 3–40 characters, letters, numbers, dot, dash or underscore." };
  if (!name) return { ok: false, status: 400, error: "Enter the member's name." };
  if (input.password.length < MIN_PASSWORD) return { ok: false, status: 400, error: `Password must be at least ${MIN_PASSWORD} characters.` };
  const row = {
    username, name, role: input.role, password_hash: await hashPassword(input.password),
    active: true, created_at: Date.now(), session_version: 1,
  };
  const id = idFor(username);
  if (appwriteEnabled()) {
    try { await createRow(TABLE, id, row); }
    catch (e) { if (isConflict(e)) return { ok: false, status: 409, error: "That username is taken." }; throw e; }
  } else {
    if (mem.has(id)) return { ok: false, status: 409, error: "That username is taken." };
    mem.set(id, { $id: id, ...row });
  }
  return { ok: true, member: toMember({ $id: id, ...row } as MemberRow) };
}

export type MemberPatch = { name?: string; role?: Role; active?: boolean; password?: string; profile?: Profile };

export async function updateMember(id: string, patch: MemberPatch): Promise<CreateResult> {
  const row = await rowById(id);
  if (!row) return { ok: false, status: 404, error: "No such member." };
  const data: Partial<MemberRow> = {};
  if (patch.name !== undefined) { const n = patch.name.trim().slice(0, 120); if (!n) return { ok: false, status: 400, error: "Enter the member's name." }; data.name = n; }
  if (patch.role !== undefined) data.role = patch.role;
  // Profile changes merge into what's stored, so a form that edits some fields keeps the others.
  if (patch.profile !== undefined) data.profile = JSON.stringify(cleanProfile({ ...parseProfile(row.profile), ...patch.profile }));
  if (patch.active !== undefined) data.active = patch.active;
  if (patch.password !== undefined) {
    if (patch.password.length < MIN_PASSWORD) return { ok: false, status: 400, error: `Password must be at least ${MIN_PASSWORD} characters.` };
    data.password_hash = await hashPassword(patch.password);
  }
  // Password change, removal or role change signs the member out of every device.
  if (patch.password !== undefined || patch.active === false || (patch.role !== undefined && patch.role !== row.role)) data.session_version = row.session_version + 1;
  const next = { ...row, ...data } as MemberRow;
  if (appwriteEnabled()) await updateRow(TABLE, id, data); else mem.set(id, next);
  return { ok: true, member: toMember(next) };
}

export async function deleteMember(id: string) {
  if (appwriteEnabled()) await deleteRow(TABLE, id); else mem.delete(id);
}

export const countOrganisers = async () => (await listMembers()).filter(m => m.role === "organiser" && m.active).length;
