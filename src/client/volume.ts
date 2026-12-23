/** Reads scans into one simple shape. After loading, every volume runs from the patient's
 *  right to left, front to back, and head to foot, so the viewer never has to think about it.
 *  The stored numbers are never changed: a CT keeps its real HU values. */

export type Numbers = Uint8Array | Int8Array | Int16Array | Uint16Array | Int32Array | Uint32Array | Float32Array | Float64Array;

export interface Volume {
  dims: [number, number, number];
  spacing: [number, number, number]; // mm
  origin: [number, number, number]; // where the first voxel sits in the patient, in mm
  data: Numbers;
  slope: number; // real value = stored number * slope + base
  base: number;
  window?: Window; // the one saved in the file, if any
  skew?: boolean; // the slices are tilted against each other, so other planes would be wrong
  flat?: boolean; // one picture, not a stack of slices
  sized: boolean; // false when the file does not say how large a pixel is
}

export interface Window {
  center: number;
  width: number;
}

/** The direction each stored axis points to, such as "RAS". */
export type Axes = string;

const TARGET = 'LPI';
const OPPOSITE: Record<string, string> = { R: 'L', L: 'R', A: 'P', P: 'A', S: 'I', I: 'S' };

export function reorient<T extends Pick<Volume, 'dims' | 'spacing' | 'origin' | 'data'>>(volume: T, axes: Axes, target: Axes = TARGET): T {
  if (axes === target) return volume;
  const { dims, spacing, origin, data } = volume;
  const strides = [1, dims[0], dims[0] * dims[1]];
  const from = [...target].map((letter) => {
    const axis = [...axes].findIndex((a) => a === letter || OPPOSITE[a] === letter);
    return { axis, flip: axes[axis] !== letter };
  });
  const out = from.map((f) => dims[f.axis]!) as Volume['dims'];
  const step = from.map((f) => (f.flip ? -strides[f.axis]! : strides[f.axis]!));
  let start = 0;
  for (const f of from) if (f.flip) start += (dims[f.axis]! - 1) * strides[f.axis]!;
  const result = new (data.constructor as new (length: number) => Numbers)(data.length);
  let i = 0;
  for (let z = 0; z < out[2]; z++)
    for (let y = 0; y < out[1]; y++) {
      let source = start + z * step[2]! + y * step[1]!;
      for (let x = 0; x < out[0]; x++, source += step[0]!) result[i++] = data[source]!;
    }
  const steps = from.map((f) => spacing[f.axis]!) as Volume['spacing'];
  // `origin` is already given along the target directions. A flipped axis starts from its other end.
  const first = from.map((f, k) => origin[k]! - (f.flip ? (dims[f.axis]! - 1) * steps[k]! : 0)) as Volume['origin'];
  return { ...volume, dims: out, spacing: steps, origin: first, data: result };
}

/** A window that shows most of the scan, leaving out the few brightest points that would darken the rest. */
export function autoWindow({ data, slope, base }: Volume): Window {
  const step = Math.max(1, Math.floor(data.length / 200_000));
  const sample = new Float32Array(Math.floor((data.length - 1) / step) + 1);
  for (let i = 0; i < sample.length; i++) sample[i] = data[i * step]!;
  sample.sort();
  const low = sample[0]!;
  const above = sample.findIndex((v) => v > low);
  const high = above < 0 ? low + 1 : sample[Math.min(sample.length - 1, Math.floor(above + (sample.length - above) * 0.995))]!;
  const [a, b] = [low * slope + base, high * slope + base];
  return { center: (a + b) / 2, width: Math.max(Math.abs(b - a), 1e-6) };
}

export async function gunzip(data: Uint8Array<ArrayBuffer>): Promise<ArrayBuffer> {
  return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

const isGzip = (b: Uint8Array) => b[0] === 0x1f && b[1] === 0x8b;

export class ReadError extends Error {
  constructor(readonly code: 'not-nifti' | 'bad-type' | 'compressed' | 'color' | 'too-large' | 'broken') {
    super(code);
  }
}

export interface Nifti extends Volume {
  axes: Axes;
}

export async function parseNifti(input: ArrayBuffer): Promise<Nifti> {
  const bytes = new Uint8Array(input);
  const buffer = isGzip(bytes) ? await gunzip(bytes) : input;
  if (buffer.byteLength < 352) throw new ReadError('not-nifti');
  const view = new DataView(buffer);
  const le = view.getInt32(0, true) === 348;
  if (!le && view.getInt32(0, false) !== 348) throw new ReadError('not-nifti');

  const dims = [42, 44, 46].map((at) => Math.max(1, view.getInt16(at, le))) as Volume['dims'];
  const spacing = [80, 84, 88].map((at) => Math.abs(view.getFloat32(at, le)) || 1) as Volume['spacing'];
  const count = dims[0] * dims[1] * dims[2];
  if (count > 260_000_000) throw new ReadError('too-large');
  const type = view.getInt16(70, le);
  const start = Math.max(352, view.getFloat32(108, le));
  const size = { 2: 1, 256: 1, 4: 2, 512: 2, 8: 4, 768: 4, 16: 4, 64: 8 }[type];
  if (!size) throw new ReadError('bad-type');
  if (start + count * size > buffer.byteLength) throw new ReadError('broken');

  let values: Numbers;
  if (size === 1 || (le && start % size === 0)) {
    const Kind = { 2: Uint8Array, 256: Int8Array, 4: Int16Array, 512: Uint16Array, 8: Int32Array, 768: Uint32Array, 16: Float32Array, 64: Float64Array }[type]!;
    values = new Kind(buffer, start, count);
  } else {
    const read = { 4: 'getInt16', 512: 'getUint16', 8: 'getInt32', 768: 'getUint32', 16: 'getFloat32', 64: 'getFloat64' }[type] as 'getInt16';
    values = Float32Array.from({ length: count }, (_, i) => view[read](start + i * size, le));
  }
  const slope = view.getFloat32(112, le) || 1;
  const [top, bottom] = [view.getFloat32(124, le), view.getFloat32(128, le)];
  return {
    dims, spacing, data: values, slope, base: view.getFloat32(112, le) ? view.getFloat32(116, le) : 0, sized: true,
    ...(top > bottom ? { window: { center: (top + bottom) / 2, width: top - bottom } } : {}),
    ...niftiSpace(view, le),
  };
}

function niftiSpace(view: DataView, le: boolean): { axes: Axes; origin: Volume['origin']; skew?: boolean } {
  const f = (at: number) => view.getFloat32(at, le);
  let columns: number[][];
  let place: number[];
  if (view.getInt16(254, le) > 0) {
    columns = [0, 1, 2].map((c) => [280, 296, 312].map((row) => f(row + c * 4)));
    place = [292, 308, 324].map(f);
  } else if (view.getInt16(252, le) > 0) {
    const [b, c, d] = [f(256), f(260), f(264)];
    const a = Math.sqrt(Math.max(0, 1 - b * b - c * c - d * d));
    const q = f(76) < 0 ? -1 : 1;
    columns = [
      [a * a + b * b - c * c - d * d, 2 * (b * c + a * d), 2 * (b * d - a * c)],
      [2 * (b * c - a * d), a * a + c * c - b * b - d * d, 2 * (c * d + a * b)],
      [2 * q * (b * d + a * c), 2 * q * (c * d - a * b), q * (a * a + d * d - b * b - c * c)],
    ];
    place = [268, 272, 276].map(f);
  } else return { axes: 'RAS', origin: [0, 0, 0] };
  const long = columns.map((c) => Math.hypot(...c));
  const tilt = (a: number, b: number) => Math.abs(columns[a]!.reduce((sum, v, i) => sum + v * columns[b]![i]!, 0)) / (long[a]! * long[b]! || 1);
  // NIfTI counts towards right, front and head. The viewer counts the other way.
  return { axes: axesFrom(columns) ?? 'RAS', origin: place.map((v) => -v) as Volume['origin'], skew: Math.max(tilt(0, 1), tilt(0, 2), tilt(1, 2)) > 0.02 };
}

/** Names each axis after the body direction it is closest to. Returns null when two axes agree on the same one. */
export function axesFrom(columns: number[][]): Axes | null {
  const taken = new Set<number>();
  let axes = '';
  for (const column of columns) {
    const size = column.map(Math.abs);
    const best = size.indexOf(Math.max(...size));
    if (taken.has(best)) return null;
    taken.add(best);
    axes += column[best]! >= 0 ? 'RAS'[best] : 'LPI'[best];
  }
  return axes;
}

/** The open samples are saved as one picture with all slices side by side. */
export async function loadAtlas(url: string, dims: Volume['dims'], spacing: Volume['spacing'], columns: number): Promise<Volume> {
  const response = await fetch(url);
  if (!response.ok) throw new ReadError('broken');
  const bitmap = await createImageBitmap(await response.blob());
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.drawImage(bitmap, 0, 0);
  const [w, h, n] = dims;
  const data = new Uint8Array(w * h * n);
  for (let k = 0; k < n; k++) {
    const tile = context.getImageData((k % columns) * w, Math.floor(k / columns) * h, w, h).data;
    for (let i = 0, at = k * w * h; i < w * h; i++) data[at + i] = tile[i * 4]!;
  }
  return { dims, spacing, origin: [0, 0, 0], data, slope: 1, base: 0, window: { center: 127.5, width: 255 }, sized: true };
}

/** The open CT keeps its real values: each slice is one 16-bit JPEG 2000 image, 1024 above its HU value. */
export async function loadPacked(url: string, spacing: Volume['spacing'], progress?: (part: number) => void): Promise<Volume> {
  const [response, { decodeJ2k }] = await Promise.all([fetch(url), import('./codecs')]);
  if (!response.ok) throw new ReadError('broken');
  const buffer = await response.arrayBuffer();
  const view = new DataView(buffer);
  const n = view.getUint32(0, true);
  let at = 4 + n * 4;
  let data = new Int16Array(0);
  let [w, h] = [0, 0];
  for (let k = 0; k < n; k++) {
    const length = view.getUint32(4 + k * 4, true);
    const slice = await decodeJ2k(new Uint8Array(buffer, at, length));
    if (!k) data = new Int16Array((w = slice.width) * (h = slice.height) * n);
    const start = k * w * h;
    for (let i = 0; i < w * h; i++) data[start + i] = slice.values[i]!;
    at += length;
    if (k % 6 === 5) {
      progress?.((k + 1) / n);
      await new Promise((r) => setTimeout(r));
    }
  }
  return { dims: [w, h, n], spacing, origin: [0, 0, 0], data, slope: 1, base: -1024, window: { center: -600, width: 1500 }, sized: true };
}

/** Opens a PNG or WebP. A 16-bit PNG keeps all of its grey levels, which a browser would throw away. */
export async function loadPicture(url: string): Promise<Volume> {
  const response = await fetch(url);
  if (!response.ok) throw new ReadError('broken');
  const blob = await response.blob();
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const png = bytes[0] === 0x89 && bytes[1] === 0x50 ? await readPng(bytes) : null;
  const flat = { origin: [0, 0, 0] as Volume['origin'], slope: 1, base: 0, flat: true };
  if (png?.data) return { ...flat, dims: [png.w, png.h, 1], spacing: [png.mm ?? 1, png.mm ?? 1, 1], data: png.data, sized: Boolean(png.mm) };
  const bitmap = await createImageBitmap(blob);
  const { width: w, height: h } = bitmap;
  const context = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!;
  context.drawImage(bitmap, 0, 0);
  const rgba = context.getImageData(0, 0, w, h).data;
  const data = new Uint8Array(w * h);
  for (let i = 0; i < data.length; i++) data[i] = Math.round(rgba[i * 4]! * 0.299 + rgba[i * 4 + 1]! * 0.587 + rgba[i * 4 + 2]! * 0.114);
  return { ...flat, dims: [w, h, 1], spacing: [png?.mm ?? 1, png?.mm ?? 1, 1], data, window: { center: 127.5, width: 255 }, sized: Boolean(png?.mm) };
}

/** Reads the size and, for 16-bit grey pictures, the pixels of a PNG. */
async function readPng(bytes: Uint8Array<ArrayBuffer>): Promise<{ w: number; h: number; mm?: number; data?: Uint16Array }> {
  const view = new DataView(bytes.buffer);
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let mm: number | undefined;
  for (let at = 8; at + 12 <= bytes.length; ) {
    const length = view.getUint32(at);
    const name = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    if (name === 'IDAT') parts.push(bytes.subarray(at + 8, at + 8 + length));
    if (name === 'pHYs' && bytes[at + 16] === 1 && view.getUint32(at + 8)) mm = 1000 / view.getUint32(at + 8);
    at += 12 + length;
  }
  const [w, h] = [view.getUint32(16), view.getUint32(20)];
  if (bytes[24] !== 16 || bytes[25] !== 0 || bytes[28] !== 0) return { w, h, mm };
  const raw = new Uint8Array(await new Response(new Blob(parts).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
  const line = w * 2;
  if (raw.length < h * (line + 1)) throw new ReadError('broken');
  const data = new Uint16Array(w * h);
  let above = new Uint8Array(line);
  for (let y = 0; y < h; y++) {
    const filter = raw[y * (line + 1)]!;
    const row = raw.subarray(y * (line + 1) + 1, (y + 1) * (line + 1));
    if (filter)
      for (let i = 0; i < line; i++) {
        const [a, b, c] = [i < 2 ? 0 : row[i - 2]!, above[i]!, i < 2 ? 0 : above[i - 2]!];
        if (filter === 1) row[i]! += a;
        else if (filter === 2) row[i]! += b;
        else if (filter === 3) row[i]! += (a + b) >> 1;
        else {
          const [pa, pb, pc] = [Math.abs(b - c), Math.abs(a - c), Math.abs(a + b - 2 * c)];
          row[i]! += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
        }
      }
    for (let x = 0; x < w; x++) data[y * w + x] = (row[x * 2]! << 8) | row[x * 2 + 1]!;
    above = row;
  }
  return { w, h, mm, data };
}

export async function decodeMask(mask: { shape: [number, number, number]; data: string }): Promise<Uint8Array> {
  const packed = Uint8Array.from(atob(mask.data), (c) => c.charCodeAt(0));
  const data = new Uint8Array(await gunzip(packed));
  if (data.length !== mask.shape[0] * mask.shape[1] * mask.shape[2]) throw new ReadError('broken');
  return data;
}
