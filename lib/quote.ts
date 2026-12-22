/** Members may quote a passage of a transcript by hand, not take the whole of it. */
export const MAX_QUOTE_WORDS = 250;

/** The text to copy: unchanged when short, otherwise its first words. */
export function quote(text: string, max = MAX_QUOTE_WORDS): { text: string; cut: boolean } {
  const words = [...text.matchAll(/\S+/g)];
  const next = words[max];
  return next ? { text: text.slice(0, next.index).trimEnd() + " …", cut: true } : { text, cut: false };
}
