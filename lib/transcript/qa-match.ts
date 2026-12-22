import type { Segment } from "./model";

/**
 * Find where each Q&A question was answered in a session's transcript, by its words.
 * No AI and no outside service: a question matches where most of its distinctive
 * words are spoken close together (the moderator reading it out, or a panelist
 * restating it). Rarer words count for more than ones said all session ("tax").
 * The answer runs from there until the moderator next takes the floor.
 * Questions that were paraphrased beyond recognition are simply not matched.
 */
export type AnswerSpot = {
  questionId: string;
  askedAt: number;     // seconds: where the question is read out
  answerStart: number; // seconds: where the answer begins
  answerEnd: number;   // seconds
  score: number;       // 0..1, share of the question's (weighted) words found
};

export const MIN_SCORE = 0.55;
const MAX_ANSWER_SEC = 20 * 60;

const STOP = new Set(("a an and are as at be been but by can could did do does doing for from had has have how i if in into is it its "
  + "me my no not of on or our please should so some such than that the their them then there these they this those to too "
  + "us was we were what when where which who whom why will with would you your yours also any about there here just "
  + "law lawyer lawyers firm firms question questions ask asking somebody someone know want like").split(" "));

/** Lowercase, drop punctuation and simple endings, so "firms'" and "firm" meet. */
export function stem(word: string): string {
  let w = word.toLowerCase().replace(/[’']s$/, "").replace(/[^\p{L}\p{N}]+/gu, "");
  if (w.length > 5 && w.endsWith("ing")) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith("ed")) w = w.slice(0, -2);
  else if (w.length > 4 && w.endsWith("es")) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) w = w.slice(0, -1);
  return w;
}

const contentWords = (text: string) => [...new Set(text.split(/\s+/).map(stem).filter(t => t.length > 1 && !STOP.has(t)))];

type Tok = { t: string; start: number; seg: number };

export function matchQuestions(segments: Segment[], questions: { id: string; text: string }[]): AnswerSpot[] {
  if (!questions.length || !segments.length) return [];
  const toks: Tok[] = [];
  segments.forEach((s, i) => s.words.forEach(w => { const t = stem(w.text); if (t) toks.push({ t, start: w.start, seg: i }); }));

  // Rarity weights: how many segments a word appears in.
  const df = new Map<string, number>();
  segments.forEach(s => new Set(s.words.map(w => stem(w.text))).forEach(t => df.set(t, (df.get(t) ?? 0) + 1)));
  const idf = (t: string) => Math.log(1 + segments.length / (1 + (df.get(t) ?? 0)));

  // The moderator: whoever says "question" in the most turns.
  const asks = new Map<number, number>();
  segments.forEach(s => { if (s.speaker !== null && s.words.some(w => stem(w.text) === "question")) asks.set(s.speaker, (asks.get(s.speaker) ?? 0) + 1); });
  const moderator = [...asks.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

  const found: (AnswerSpot & { fit: number })[] = [];
  for (const q of questions) {
    const words = contentWords(q.text).filter(t => df.has(t) || t.length > 3);
    if (words.length < 2) continue;
    const weight = new Map(words.map(t => [t, idf(t)]));
    const total = [...weight.values()].reduce((a, b) => a + b, 0);
    const span = Math.max(24, words.length * 3);

    // Slide a window over the transcript, keeping counts of the question's words in it.
    const inWin = new Map<string, number>();
    let have = 0;
    const scores = new Float64Array(Math.max(0, toks.length));
    const add = (t: string, d: number) => {
      const w = weight.get(t); if (w === undefined) return;
      const c = (inWin.get(t) ?? 0) + d; inWin.set(t, c);
      if (d > 0 && c === 1) have += w; else if (d < 0 && c === 0) have -= w;
    };
    for (let i = 0; i < Math.min(span, toks.length); i++) add(toks[i].t, 1);
    for (let i = 0; i < toks.length; i++) {
      scores[i] = have / total;
      add(toks[i].t, -1);
      if (i + span < toks.length) add(toks[i + span].t, 1);
    }
    let best = 0;
    for (const s of scores) if (s > best) best = s;
    if (best < MIN_SCORE) continue;

    // Strong readings of the question, at least a minute apart. Moderators often read
    // a batch of questions, then repeat each one just before it is answered: use the last.
    const floor = Math.max(MIN_SCORE, best - 0.1);
    let pick = -1;
    for (let i = 0; i < toks.length; i++) {
      if (scores[i] < floor) continue;
      let j = i; while (j + 1 < toks.length && scores[j + 1] >= scores[j] && toks[j + 1].start - toks[i].start < 60) j++;
      if (pick < 0 || toks[j].start - toks[pick].start > 60) pick = j; else if (scores[j] > scores[pick]) pick = j;
      i = j;
    }
    // First of the question's words in the chosen window: where the reading starts.
    let first = pick;
    for (let k = pick; k < Math.min(toks.length, pick + span); k++) if (weight.has(toks[k].t)) { first = k; break; }
    const at = toks[first];
    const reader = segments[at.seg].speaker;

    // The moderator reading it out: the answer starts with the next panelist to speak.
    // A panelist restating it is already answering: the answer starts here.
    const host = moderator ?? reader;
    let ansSeg = at.seg;
    if (reader === host) {
      ansSeg = segments.findIndex((s, k) => k > at.seg && s.speaker !== host);
      if (ansSeg < 0) continue;
    }
    const answerStart = ansSeg === at.seg ? at.start : segments[ansSeg].start;
    // Ends when the moderator next takes the floor (other panelists adding on are part of it).
    let answerEnd = segments[segments.length - 1].end;
    for (let k = ansSeg + 1; k < segments.length; k++) {
      // (Ignoring the first 20 s: moderators often repeat the question for the panelist.)
      if (segments[k].speaker === host && segments[k].words.length >= 15 && segments[k].start > answerStart + 20) { answerEnd = segments[k].start; break; }
    }
    answerEnd = Math.min(answerEnd, answerStart + MAX_ANSWER_SEC);
    // How much of the question the answer itself talks about (first ~200 words).
    const from = toks.findIndex(t => t.start >= answerStart - 0.01);
    const said = new Set(toks.slice(from, from + 200).map(t => t.t));
    const fit = [...weight].reduce((acc, [t, w]) => acc + (said.has(t) ? w : 0), 0) / total;
    // Start at the beginning of the turn where it's read, if that's only a few seconds earlier.
    const turn = segments[at.seg].start;
    const askedAt = at.start - turn <= 20 ? turn : Math.max(0, at.start - 1);
    found.push({ questionId: q.id, askedAt, answerStart, answerEnd, score: Math.round(best * 100) / 100, fit });
  }
  // Questions read out together (a batch) compete for the answer that follows: keep the
  // one the answer actually talks about, and leave the rest unmatched rather than point
  // at someone else's answer.
  const rival = (a: AnswerSpot, b: AnswerSpot) => (b.askedAt > a.askedAt + 1 && b.askedAt <= a.answerStart + 30) || Math.abs(a.answerStart - b.answerStart) < 30;
  return found
    .filter(a => !found.some(b => b !== a && (rival(a, b) || rival(b, a)) && (b.fit > a.fit || (b.fit === a.fit && b.askedAt > a.askedAt))))
    .map(({ fit: _fit, ...a }) => a); // eslint-disable-line @typescript-eslint/no-unused-vars
}
