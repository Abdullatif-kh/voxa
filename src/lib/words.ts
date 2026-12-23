/** Small helpers for words. */

/** "3 scans", with the Arabic forms for one, two, a few and many. */
export function scansText(n: number, t: (en: string, ar: string) => string): string {
  const ar = n === 0 ? 'بدون أشعة' : n === 1 ? 'أشعة واحدة' : n === 2 ? 'أشعتان' : n <= 10 ? `${n} أشعات` : `${n} أشعة`;
  return t(n === 0 ? 'No scans' : n === 1 ? '1 scan' : `${n} scans`, ar);
}

/** Puts words at the cursor, with one space around them, and replaces what is selected. */
export function insertAt(text: string, start: number, end: number, words: string): { text: string; at: number } {
  const [before, after] = [text.slice(0, start), text.slice(end)];
  const said = words.trim();
  const left = before && !/\s$/.test(before) ? ' ' : '';
  const right = after && !/^[\s.,،؛:!?؟)]/.test(after) ? ' ' : '';
  return { text: before + left + said + right + after, at: (before + left + said).length };
}

/** An empty part such as [Write your conclusion] is where the words belong: the one at the cursor, or the first one
 *  when the doctor has not put the cursor anywhere yet. */
export function gapFor(text: string, start: number, end: number, placed: boolean): [number, number] | null {
  if (start !== end) return null;
  const gaps = [...text.matchAll(/\[[^\]]+\]/g)].map((g): [number, number] => [g.index, g.index + g[0].length]);
  return gaps.find(([from, to]) => placed && start >= from && start <= to) ?? (placed ? null : (gaps[0] ?? null));
}
