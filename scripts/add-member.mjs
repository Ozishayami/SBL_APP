#!/usr/bin/env node
/**
 * Create a member or organiser account directly in Appwrite (used to create
 * the first organiser; after that, use Organiser → Members in the app).
 *
 *   APPWRITE_PROJECT_ID=... APPWRITE_API_KEY=... \
 *   node scripts/add-member.mjs <username> "<Full name>" [member|organiser]
 *
 * Prints a generated password once. Same hashing as lib/auth/members.ts.
 */
import { createHash, randomBytes, randomInt, scryptSync } from "node:crypto";

const [username, name, role = "member"] = process.argv.slice(2);
if (!username || !name || !["member", "organiser"].includes(role)) {
  console.error('Usage: node scripts/add-member.mjs <username> "<Full name>" [member|organiser]');
  process.exit(1);
}
const { APPWRITE_PROJECT_ID: project, APPWRITE_API_KEY: key } = process.env;
if (!project || !key) { console.error("Set APPWRITE_PROJECT_ID and APPWRITE_API_KEY."); process.exit(1); }
const endpoint = (process.env.APPWRITE_ENDPOINT || "https://fra.cloud.appwrite.io/v1").replace(/\/$/, "");
const db = process.env.APPWRITE_DATABASE_ID || "sbl";

const u = username.trim().toLowerCase();
if (!/^[a-z0-9][a-z0-9._-]{2,39}$/.test(u)) { console.error("Username: 3-40 characters, letters, numbers, dot, dash or underscore."); process.exit(1); }

const WORDS = "amber anchor atlas beacon cedar coral delta ember falcon harbor island jasper kite lagoon maple meadow nova onyx orbit pebble quartz raven river sable summit tango tide velvet willow zephyr".split(" ");
const password = `${WORDS[randomInt(WORDS.length)]}-${WORDS[randomInt(WORDS.length)]}-${randomInt(1000, 10000)}`;
const salt = randomBytes(16);
const hash = scryptSync(password, salt, 32, { N: 16384, r: 8, p: 1 });
const password_hash = `scrypt$16384$8$1$${salt.toString("base64")}$${hash.toString("base64")}`;
const rowId = "h" + createHash("sha256").update(["member", u].join("\u0000")).digest("hex").slice(0, 32);

const res = await fetch(`${endpoint}/tablesdb/${db}/tables/members/rows`, {
  method: "POST",
  headers: { "Content-Type": "application/json", "X-Appwrite-Project": project, "X-Appwrite-Key": key },
  body: JSON.stringify({ rowId, data: { username: u, name: name.trim(), role, password_hash, active: true, created_at: Date.now(), session_version: 1 } }),
});
if (res.status === 409) { console.error("That username is taken."); process.exit(1); }
if (!res.ok) { console.error(`Appwrite ${res.status}: ${await res.text()}`); process.exit(1); }
console.log(`Created ${role} "${u}". Password (shown once): ${password}`);
