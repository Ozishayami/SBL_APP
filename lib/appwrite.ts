import "server-only";
import { createHash } from "node:crypto";

/**
 * Minimal Appwrite TablesDB client (REST, no SDK), server side only.
 * Env: APPWRITE_PROJECT_ID, APPWRITE_API_KEY (secret, rows.read + rows.write),
 * optional APPWRITE_ENDPOINT (default Frankfurt) and APPWRITE_DATABASE_ID (default "sbl").
 * Phones never talk to Appwrite directly: tables have no public permissions.
 */
export const appwriteEnabled = () => Boolean(process.env.APPWRITE_PROJECT_ID && process.env.APPWRITE_API_KEY);

const endpoint = () => (process.env.APPWRITE_ENDPOINT || "https://fra.cloud.appwrite.io/v1").replace(/\/$/, "");
const db = () => process.env.APPWRITE_DATABASE_ID || "sbl";

export class AppwriteError extends Error {
  constructor(public status: number, public type: string, message: string) { super(message); }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${endpoint()}/tablesdb/${db()}/tables/${path}`, {
    method,
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      "X-Appwrite-Project": process.env.APPWRITE_PROJECT_ID!,
      "X-Appwrite-Key": process.env.APPWRITE_API_KEY!,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 204) return undefined as T;
  const json = await res.json().catch(() => ({})) as T & { message?: string; type?: string };
  if (!res.ok) throw new AppwriteError(res.status, json.type ?? "", `Appwrite ${res.status} ${json.type ?? ""}: ${json.message ?? ""}`.slice(0, 300));
  return json;
}

export type Row = { $id: string } & Record<string, unknown>;

/** Appwrite query strings (JSON form, as the REST API takes them). */
export const Q = {
  equal: (attribute: string, value: string | number | boolean) => JSON.stringify({ method: "equal", attribute, values: [value] }),
  limit: (n: number) => JSON.stringify({ method: "limit", values: [n] }),
  cursorAfter: (id: string) => JSON.stringify({ method: "cursorAfter", values: [id] }),
  greaterThan: (attribute: string, value: number) => JSON.stringify({ method: "greaterThan", attribute, values: [value] }),
};

const qs = (queries: string[]) => queries.map(q => `queries[]=${encodeURIComponent(q)}`).join("&");

export async function getRow<T extends Row>(table: string, id: string): Promise<T | null> {
  try { return await call<T>("GET", `${table}/rows/${encodeURIComponent(id)}`); }
  catch (e) { if (e instanceof AppwriteError && e.status === 404) return null; throw e; }
}

/** All rows matching the queries, paging through with a cursor. */
export async function listRows<T extends Row>(table: string, queries: string[], max = 10_000): Promise<T[]> {
  const out: T[] = [];
  const page = 1000;
  for (let cursor: string | undefined; out.length < max;) {
    const r = await call<{ rows: T[] }>("GET", `${table}/rows?${qs([...queries, Q.limit(page), ...(cursor ? [Q.cursorAfter(cursor)] : [])])}`);
    out.push(...r.rows);
    if (r.rows.length < page) break;
    cursor = r.rows[r.rows.length - 1].$id;
  }
  return out;
}

export const createRow = (table: string, id: string, data: Record<string, unknown>) => call<Row>("POST", `${table}/rows`, { rowId: id, data });
export const upsertRow = (table: string, id: string, data: Record<string, unknown>) => call<Row>("PUT", `${table}/rows/${encodeURIComponent(id)}`, { data });
export const updateRow = (table: string, id: string, data: Record<string, unknown>) => call<Row>("PATCH", `${table}/rows/${encodeURIComponent(id)}`, { data });
export async function deleteRow(table: string, id: string) {
  try { await call("DELETE", `${table}/rows/${encodeURIComponent(id)}`); }
  catch (e) { if (!(e instanceof AppwriteError && e.status === 404)) throw e; }
}
export const deleteRows = (table: string, queries: string[]) => call("DELETE", `${table}/rows`, { queries });

export const isConflict = (e: unknown) => e instanceof AppwriteError && e.status === 409;

/** Deterministic row id (≤ 36 chars) so a unique pair can't be written twice. */
export const rowId = (...parts: (string | number)[]) => "h" + createHash("sha256").update(parts.join("\u0000")).digest("hex").slice(0, 32);

// ---------- Storage (private buckets, server key only) ----------
const storageHeaders = () => ({ "X-Appwrite-Project": process.env.APPWRITE_PROJECT_ID!, "X-Appwrite-Key": process.env.APPWRITE_API_KEY! });

export async function uploadFile(bucket: string, fileId: string, bytes: Uint8Array, type: string, name: string): Promise<void> {
  const fd = new FormData();
  fd.append("fileId", fileId);
  fd.append("file", new Blob([bytes as BlobPart], { type }), name);
  const res = await fetch(`${endpoint()}/storage/buckets/${bucket}/files`, { method: "POST", headers: storageHeaders(), body: fd, cache: "no-store" });
  if (!res.ok) {
    const j = await res.json().catch(() => ({})) as { message?: string; type?: string };
    throw new AppwriteError(res.status, j.type ?? "", `Appwrite storage ${res.status} ${j.type ?? ""}: ${j.message ?? ""}`.slice(0, 300));
  }
}

/** Raw file response (body + content type), or null if missing. */
export async function viewFile(bucket: string, fileId: string): Promise<Response | null> {
  const res = await fetch(`${endpoint()}/storage/buckets/${bucket}/files/${encodeURIComponent(fileId)}/view`, { headers: storageHeaders(), cache: "no-store" });
  if (res.status === 404) return null;
  if (!res.ok) throw new AppwriteError(res.status, "", `Appwrite storage ${res.status}`);
  return res;
}

export async function deleteFile(bucket: string, fileId: string): Promise<void> {
  const res = await fetch(`${endpoint()}/storage/buckets/${bucket}/files/${encodeURIComponent(fileId)}`, { method: "DELETE", headers: storageHeaders(), cache: "no-store" });
  if (!res.ok && res.status !== 404) throw new AppwriteError(res.status, "", `Appwrite storage ${res.status}`);
}
