import "server-only";
import { getSession, getSpeaker } from "@/lib/data";
import { getLabels } from "@/lib/labels-store";
import { loadProgramme } from "@/lib/programme-store";
import { getTranscript, listRecordings, visibleToMembers } from "@/lib/recordings-store";
import { applyLabels } from "@/lib/transcript/labels";
import { buildIndex, searchTranscript, type SearchIndex } from "@/lib/transcript/search";

export type SearchMoment = { t: number; end: number; speaker?: string; before: string; match: string; after: string };
export type SearchHit = { recordingId: string; sessionId: string; title: string; total: number; moments: SearchMoment[] };

const MAX_MOMENTS = 40; // per recording
const KEEP = 60, TTL = 10 * 60_000; // transcripts kept in memory; they only change if one is made again
const cache = new Map<string, { at: number; index: Promise<SearchIndex> }>();

function indexFor(id: string): Promise<SearchIndex> {
  const hit = cache.get(id);
  if (hit && Date.now() - hit.at < TTL) return hit.index;
  const index = getTranscript(id).then(s => buildIndex(s ?? []));
  cache.delete(id);
  cache.set(id, { at: Date.now(), index });
  index.catch(() => cache.delete(id)); // try again next time
  if (cache.size > KEEP) cache.delete(cache.keys().next().value!);
  return index;
}

/** Search every published recording's transcript. Best matches first. */
export async function searchRecordings(query: string): Promise<SearchHit[]> {
  await loadProgramme();
  const recs = (await listRecordings()).filter(r => r.status === "ready" && r.transcriptStatus === "ready" && visibleToMembers(r));
  const hits = await Promise.all(recs.map(async r => {
    const index = await indexFor(r.id);
    const found = searchTranscript(index, query);
    if (!found.length) return null;
    const labels = await getLabels(r.sessionId!);
    const named = applyLabels(index.segments, labels, id => getSpeaker(id)?.name);
    const nameOf = (id: string) => { const who = named.who(named.segments.find(s => s.id === id)?.speaker ?? null); return who?.confirmed ? who.name : undefined; };
    return {
      exact: found.filter(m => m.exact).length,
      hit: {
        recordingId: r.id, sessionId: r.sessionId!, title: r.title || getSession(r.sessionId!)!.title, total: found.length,
        moments: found.slice(0, MAX_MOMENTS).map(({ t, end, segmentId, before, match, after }) => ({ t, end, speaker: nameOf(segmentId), before, match, after })),
      } satisfies SearchHit,
    };
  }));
  return hits.filter(h => h !== null).sort((a, b) => b.exact - a.exact || b.hit.total - a.hit.total).slice(0, 20).map(h => h.hit);
}
