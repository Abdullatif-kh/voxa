/** What happens to a scan before and after a network that runs in the browser.
 *  It repeats models/voxa_models/adapters step by step, so both give the same answer. */

import type { Place } from './tasks';

type Numbers = ArrayLike<number>;
type Size = [number, number, number];

/** Zero mean and unit variance over the brain, ignoring the empty background. */
export function normalize(data: Numbers, slope = 1, base = 0): Float32Array {
  const out = new Float32Array(data.length);
  let [n, sum, squares] = [0, 0, 0];
  for (let i = 0; i < data.length; i++) {
    const v = data[i]! * slope + base;
    if (!v) continue;
    out[i] = v;
    n++;
    sum += v;
    squares += v * v;
  }
  if (!n) return out;
  const mean = sum / n;
  const spread = Math.max(Math.sqrt(Math.max(0, squares / n - mean * mean)), 1e-6);
  for (let i = 0; i < out.length; i++) if (out[i]) out[i] = (out[i]! - mean) / spread;
  return out;
}

/** Smallest box around the brain whose sides fit the network's down-sampling. */
export function brainBox(channels: Numbers[], dims: Size, multiple = 8): { start: Size; size: Size } | null {
  const [w, h, n] = dims;
  const low = [w, h, n];
  const high = [-1, -1, -1];
  for (const data of channels)
    for (let z = 0, i = 0; z < n; z++)
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++, i++)
          if (data[i]) {
            if (x < low[0]!) low[0] = x;
            if (x > high[0]!) high[0] = x;
            if (y < low[1]!) low[1] = y;
            if (y > high[1]!) high[1] = y;
            if (z < low[2]!) low[2] = z;
            if (z > high[2]!) high[2] = z;
          }
  if (high[0]! < 0) return null;
  const size = dims.map((limit, a) => Math.min(Math.ceil((high[a]! - low[a]! + 1) / multiple) * multiple, Math.floor(limit / multiple) * multiple)) as Size;
  const start = dims.map((limit, a) => Math.max(0, Math.min(low[a]! - Math.floor((size[a]! - (high[a]! - low[a]! + 1)) / 2), limit - size[a]!))) as Size;
  return size.every((s) => s > 0) ? { start, size } : null;
}

/** Longest distance in mm inside one slice, over all slices. */
export function longest(mask: Uint8Array, dims: Size, spacing: Numbers, value: number): number {
  const [w, h, n] = dims;
  let best = 0;
  for (let z = 0; z < n; z++) {
    const points: number[] = [];
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) if (mask[z * w * h + y * w + x] === value) points.push(x * spacing[0]!, y * spacing[1]!);
    for (let a = 0; points.length && a < 60; a++) {
      const [c, s] = [Math.cos((a * Math.PI) / 60), Math.sin((a * Math.PI) / 60)];
      let [low, high] = [Infinity, -Infinity];
      for (let i = 0; i < points.length; i += 2) {
        const along = points[i]! * c + points[i + 1]! * s;
        if (along < low) low = along;
        if (along > high) high = along;
      }
      best = Math.max(best, high - low);
    }
  }
  return best;
}

/** Which part of the brain the marked area is in. The mask counts towards right, front and head. */
export function sideOf(mask: Uint8Array, dims: Size, box: { start: Size; size: Size }): Place | undefined {
  const [w, h] = dims;
  let [n, x, y] = [0, 0, 0];
  for (let i = 0; i < mask.length; i++) if (mask[i]) { n++; x += i % w; y += Math.floor(i / w) % h; }
  if (!n) return undefined;
  const across = (x / n - box.start[0]) / box.size[0];
  const along = (y / n - box.start[1]) / box.size[1];
  return `${across > 0.55 ? 'right' : across < 0.45 ? 'left' : 'middle'}_${along > 0.58 ? 'front' : along < 0.42 ? 'back' : 'centre'}`;
}

/** The middle square of a chest X-ray, 224 pixels wide, from -1024 to 1024. `bits` is 8 or 16. */
export function chestInput(data: Numbers, w: number, h: number, bits: 8 | 16): Float32Array {
  const side = Math.min(w, h);
  const [left, top] = [(w - side) >> 1, (h - side) >> 1];
  const square = new Float32Array(side * side);
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      const v = data[(y + top) * w + x + left]!;
      square[y * side + x] = bits === 16 ? v >> 8 : v;
    }
  const small = shrink(square, side, 224);
  for (let i = 0; i < small.length; i++) small[i] = ((small[i]! / 255) * 2 - 1) * 1024;
  return small;
}

/** Blurs and then samples between pixels, the way scikit-image makes a picture smaller. */
export function shrink(square: Float32Array, side: number, to: number): Float32Array {
  const factor = side / to;
  const sigma = Math.max(0, (factor - 1) / 2);
  const mirror = (i: number, n: number) => { while (n > 1 && (i < 0 || i >= n)) i = i < 0 ? -i : 2 * (n - 1) - i; return n > 1 ? i : 0; };
  const reach = Math.floor(4 * sigma + 0.5);
  const weights = Float64Array.from({ length: 2 * reach + 1 }, (_, i) => (sigma ? Math.exp(-0.5 * ((i - reach) / sigma) ** 2) : 1));
  const total = weights.reduce((a, b) => a + b, 0);
  // Only the points that are sampled are worked out, first across and then down.
  const plan = Array.from({ length: to }, (_, i) => {
    const at = (i + 0.5) * factor - 0.5;
    const low = Math.floor(at);
    const taps = new Map<number, number>();
    for (const [place, share] of [[low, low + 1 - at], [low + 1, at - low]] as const)
      if (share > 0) weights.forEach((v, k) => { const p = mirror(mirror(place, side) + k - reach, side); taps.set(p, (taps.get(p) ?? 0) + (v / total) * share); });
    return [...taps];
  });
  const across = new Float32Array(to * side);
  for (let y = 0; y < side; y++)
    for (let i = 0; i < to; i++) {
      let sum = 0;
      for (const [p, v] of plan[i]!) sum += square[y * side + p]! * v;
      across[y * to + i] = sum;
    }
  const out = new Float32Array(to * to);
  for (let j = 0; j < to; j++)
    for (let i = 0; i < to; i++) {
      let sum = 0;
      for (const [p, v] of plan[j]!) sum += across[p * to + i]! * v;
      out[j * to + i] = sum;
    }
  return out;
}

/** The order in which the chest network gives its scores. */
export const CHEST: [key: string, label: string][] = [
  'Atelectasis', 'Consolidation', 'Infiltration', 'Pneumothorax', 'Edema', 'Emphysema', 'Fibrosis', 'Effusion', 'Pneumonia',
  'Pleural_Thickening', 'Cardiomegaly', 'Nodule', 'Mass', 'Hernia', 'Lung Lesion', 'Fracture', 'Lung Opacity', 'Enlarged Cardiomediastinum',
].map((name) => [name === 'Edema' ? 'lung_edema' : name.toLowerCase().replaceAll(' ', '_'), name.replaceAll('_', ' ')]);
