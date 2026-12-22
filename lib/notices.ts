import "server-only";
import { appwriteEnabled, getRow, upsertRow, type Row } from "@/lib/appwrite";
import type { Profile } from "@/lib/auth/members";
import { bodyOf } from "@/lib/bodies";
import { getEvent, getSession } from "@/lib/data";
import { loadProgramme } from "@/lib/programme-store";
import { listRecordings, visibleToMembers } from "@/lib/recordings-store";

/**
 * What followers of a body are told about: a new event, recording or transcript.
 *
 * Something is new when members can first see it, whichever way that happened
 * (published, linked to a session, shown again, transcript finished). So each
 * check compares what is visible now with app_settings row "notices", which
 * holds when each thing was first seen: { "e:<event>" | "r:<recording>" | "t:<recording>": ms }.
 * What was already there when the log began is stored as 0 and never announced.
 */
export type Notice = { id: string; kind: "event" | "recording" | "transcript"; body: string; label: string; title: string; eventSlug: string; href: string; at: number };
export type FirstSeen = Record<string, number>;
const KEY = "notices";
export const MAX_NOTICES = 40;

/** Adds anything not seen before. Pure. */
export function markSeen(log: FirstSeen | null, visible: string[], now: number): { log: FirstSeen; changed: boolean } {
  const fresh = visible.filter(id => !(log && id in log));
  return { log: { ...log, ...Object.fromEntries(fresh.map(id => [id, log ? now : 0])) }, changed: !log || fresh.length > 0 };
}

/** One member's notices: bodies they follow, from the moment they followed. Newest first. Pure. */
export function noticesFor(all: Notice[], p: Pick<Profile, "following" | "followSince" | "noticesSeenMs">) {
  return all.filter(n => p.following?.includes(n.body) && n.at > (p.followSince?.[n.body] ?? 0))
    .sort((a, b) => b.at - a.at).slice(0, MAX_NOTICES)
    .map(n => ({ ...n, unread: n.at > (p.noticesSeenMs ?? 0) }));
}

let mem: FirstSeen | null = null;
export async function allNotices(now = Date.now()): Promise<Notice[]> {
  const p = await loadProgramme();
  if (p.sample) return [];
  const recs = (await listRecordings()).filter(r => r.status === "ready" && visibleToMembers(r));
  const events = p.events.filter(e => e.published !== false);
  const visible = [...events.map(e => `e:${e.slug}`), ...recs.flatMap(r => r.transcriptStatus === "ready" ? [`r:${r.id}`, `t:${r.id}`] : [`r:${r.id}`])];
  const row = appwriteEnabled() ? await getRow<Row & { value: string }>("app_settings", KEY) : null;
  const { log, changed } = markSeen(appwriteEnabled() ? (row ? JSON.parse(row.value) as FirstSeen : null) : mem, visible, now);
  if (changed) {
    if (appwriteEnabled()) await upsertRow("app_settings", KEY, { value: JSON.stringify(log), updated_ms: now });
    else mem = log;
  }
  return [
    ...events.map((e): Notice => ({ id: `e:${e.slug}`, kind: "event", body: bodyOf(e).id, label: "New event", title: e.title, eventSlug: e.slug, href: `/events/${e.slug}`, at: log[`e:${e.slug}`]! })),
    ...recs.flatMap((r): Notice[] => {
      const s = getSession(r.sessionId!)!, body = bodyOf(getEvent(s.eventSlug)!).id, title = r.title || s.title;
      const rec = log[`r:${r.id}`]!, tx = r.transcriptStatus === "ready" ? log[`t:${r.id}`]! : 0;
      const n = (id: string, kind: Notice["kind"], label: string, href: string, at: number): Notice => ({ id, kind, body, label, title, eventSlug: s.eventSlug, href, at });
      return [
        n(`r:${r.id}`, "recording", tx === rec && tx ? "New recording with transcript" : "New recording", `/listen/${r.id}`, rec),
        ...(tx > rec ? [n(`t:${r.id}`, "transcript", "Transcript available", `/listen/${r.id}/transcript`, tx)] : []),
      ];
    }),
  ].filter(n => n.at > 0);
}
