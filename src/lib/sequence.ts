/** Tells the four brain series apart by how they look, for files whose names say nothing. It is only a guess, so the doctor
 *  is always asked to check it. Works on four series of one scan that are aligned with each other. */
export interface Look { size: string; empty: number; values: Float32Array } // the same places of every series

export function lookOf(scan: { dims: readonly number[]; data: ArrayLike<number>; slope: number; base: number }): Look {
  const step = Math.max(1, Math.floor(scan.data.length / 60_000)) | 1;
  const values = new Float32Array(Math.ceil(scan.data.length / step));
  for (let i = 0, k = 0; i < scan.data.length; i += step, k++) values[k] = scan.data[i]! * scan.slope + scan.base;
  return { size: scan.dims.join(), empty: values.filter((v) => v === 0).length / values.length, values };
}

const at = (sorted: Float32Array, part: number) => sorted[Math.floor((sorted.length - 1) * part)]!;

function alike(a: Float32Array, b: Float32Array): number {
  const n = a.length;
  let [ma, mb] = [0, 0];
  for (let i = 0; i < n; i++) { ma += a[i]! / n; mb += b[i]! / n; }
  let [ab, aa, bb] = [0, 0, 0];
  for (let i = 0; i < n; i++) { const [x, y] = [a[i]! - ma, b[i]! - mb]; ab += x * y; aa += x * x; bb += y * y; }
  return ab / Math.sqrt(aa * bb || 1);
}

/** Four aligned series with nothing but zeros around them are how a brain without its skull is shared. */
export const looksLikeBrain = (looks: (Look | undefined)[]): boolean => looks.length === 4 && looks.every((l) => l && l.empty > 0.5 && l.size === looks[0]!.size);

/** The kind of each series, in the order they came, or null when they cannot be compared. */
export function guessSequences(looks: Look[]): string[] | null {
  if (looks.length !== 4 || looks.some((l) => l.size !== looks[0]!.size)) return null;
  const inside: number[] = [];
  for (let i = 0; i < looks[0]!.values.length; i++) if (looks.every((l) => l.values[i]! > 0)) inside.push(i);
  if (inside.length < 500) return null;
  const parts = looks.map((l) => Float32Array.from(inside, (i) => l.values[i]!));
  const facts = parts.map((p) => { const s = p.slice().sort(); return { middle: at(s, 0.5) / at(s, 0.95), top: at(s, 0.995) / at(s, 0.95) }; });
  // Water is bright only on T2, so most of the brain is far darker than its brightest parts.
  const t2 = facts.reduce((best, f, i) => (f.middle < facts[best]!.middle ? i : best), 0);
  const rest = [0, 1, 2, 3].filter((i) => i !== t2) as [number, number, number];
  // T1 before and after contrast look most alike. The one with the brightest spots is the one with contrast.
  const pairs = [[rest[0], rest[1], rest[2]], [rest[0], rest[2], rest[1]], [rest[1], rest[2], rest[0]]] as const;
  const [a, b, flair] = pairs.map((p) => ({ p, score: alike(parts[p[0]]!, parts[p[1]]!) })).sort((x, y) => y.score - x.score)[0]!.p;
  const [t1c, t1] = facts[a]!.top > facts[b]!.top ? [a, b] : [b, a];
  const out: string[] = [];
  out[t2] = 't2'; out[flair] = 'flair'; out[t1c] = 't1c'; out[t1] = 't1';
  return out;
}
