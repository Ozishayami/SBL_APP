import type { Segment } from "./model";

/**
 * Find where something was said in a transcript. A moment is either the exact phrase,
 * or (when the words aren't said together) all the main words within a few seconds.
 */
export type Moment = { t: number; end: number; segmentId: string; before: string; match: string; after: string; exact: boolean };
type Tok = { n: string; seg: number; word: number };
export type SearchIndex = { segments: Segment[]; toks: Tok[] };

const SMALL = new Set("a an and are as at be by do does for from how in is it of on or that the to was what when who why with".split(" "));
// Ways the transcriber writes terms lawyers type as initials.
const ALIASES: Record<string, string[]> = { paye: ["paye", "payee"], wht: ["wht", "withholding tax"], vat: ["vat", "value added tax"] };
const NEAR = 20;        // words: how close the main words must be
const APART = 30;       // seconds: mentions closer than this are one moment
const CONTEXT = 14;     // words shown either side

/** Lowercase, no accents or punctuation, singular. */
function norm(w: string): string {
  if (w.length > 4 && w.endsWith("ies")) return w.slice(0, -3) + "y";
  if (w.length > 4 && /(x|s|z|ch|sh)es$/.test(w)) return w.slice(0, -2);
  return w.length > 3 && w.endsWith("s") && !/(s|u|i)s$/.test(w) ? w.slice(0, -1) : w;
}
const split = (text: string) => text.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[’']s\b/g, "").replace(/[’']/g, "").split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(norm);

export function buildIndex(segments: Segment[]): SearchIndex {
  const toks: Tok[] = [];
  segments.forEach((s, seg) => s.words.forEach((w, word) => { for (const n of split(w.text)) toks.push({ n, seg, word }); }));
  return { segments, toks };
}

/** The query as typed, plus versions with its initials written the transcriber's way. */
function phrases(query: string): string[][] {
  let out: string[][] = [[]];
  for (const w of split(query).slice(0, 12)) {
    const ways = (ALIASES[w] ?? [w]).map(split);
    out = out.flatMap(p => ways.map(x => [...p, ...x])).slice(0, 12);
  }
  return out.filter(p => p.length);
}
/** Long enough words also match their longer forms: "withhold" finds "withholding". */
const same = (q: string, n: string) => q === n || (q.length >= 4 && !(q in ALIASES) && n.startsWith(q));

export function searchTranscript({ segments, toks }: SearchIndex, query: string): Moment[] {
  const spans: { a: number; b: number; exact: boolean }[] = [];
  for (const p of phrases(query)) {
    for (let i = 0; i + p.length <= toks.length; i++) if (p.every((q, k) => same(q, toks[i + k]!.n))) spans.push({ a: i, b: i + p.length - 1, exact: true });
    const main = [...new Set(p.filter(q => !SMALL.has(q)))];
    if (main.length < 2) continue;
    const last = new Map<string, number>(); // main word -> where it was last said
    toks.forEach((t, i) => {
      let hit = false;
      for (const q of main) if (same(q, t.n)) { last.set(q, i); hit = true; }
      if (!hit || last.size < main.length) return;
      const a = Math.min(...last.values());
      if (i - a < NEAR + main.length) spans.push({ a, b: i, exact: false });
    });
  }
  const at = (i: number) => segments[toks[i]!.seg]!.words[toks[i]!.word]!;
  const kept: typeof spans = [];
  for (const s of spans.sort((x, y) => Number(y.exact) - Number(x.exact) || x.a - y.a)) {
    if (!kept.some(k => Math.abs(at(k.a).start - at(s.a).start) < APART)) kept.push(s);
  }
  return kept.map(({ a, b, exact }) => {
    const A = toks[a]!, B = toks[b]!;
    const side = (from: Tok, step: 1 | -1) => { // words before or after, while the same person is speaking
      const words: string[] = [];
      let { seg, word } = from, cut = true;
      for (;;) {
        word += step;
        if (word < 0 || word >= segments[seg]!.words.length) {
          seg += step;
          if (!segments[seg] || segments[seg]!.speaker !== segments[from.seg]!.speaker || !segments[seg]!.words.length) { cut = false; break; }
          word = step > 0 ? 0 : segments[seg]!.words.length - 1;
        }
        if (words.length === CONTEXT) break;
        words.push(segments[seg]!.words[word]!.text);
      }
      if (step < 0) words.reverse();
      return step < 0 ? (cut ? "… " : "") + words.join(" ") : words.join(" ") + (cut ? " …" : "");
    };
    const match: string[] = [];
    for (let s = A.seg; s <= B.seg; s++) segments[s]!.words.forEach((w, i) => { if ((s > A.seg || i >= A.word) && (s < B.seg || i <= B.word)) match.push(w.text); });
    return { t: at(a).start, end: at(b).end, segmentId: segments[A.seg]!.id, before: side(A, -1), match: match.join(" "), after: side(B, 1), exact };
  });
}
