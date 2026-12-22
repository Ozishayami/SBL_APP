/**
 * Where a read-along box should scroll so the spoken line sits second from the top.
 * `wordTop` and `boxTop` are positions on screen, so it doesn't matter how the box is laid out.
 */
export function readAlongTop(wordTop: number, boxTop: number, scrolled: number, line: number): number {
  return Math.max(0, Math.round(wordTop - boxTop + scrolled - line));
}
