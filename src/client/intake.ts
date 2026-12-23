/** Gets files ready before they leave the computer. Only pixels and sizes are kept:
 *  a DICOM file is never sent. Its image is copied into a new NIfTI or PNG file instead. */
import dicomParser, { type DataSet } from 'dicom-parser';
import { bodyOf, type Body } from '~/lib/recommend';
import { guessSequences, looksLikeBrain, lookOf, type Look } from '~/lib/sequence';
import { TASKS, type Task } from '~/lib/tasks';
import { decodeJ2k, decodeJpeg, decodeJpegLs, decodeLossless, decodeRle } from './codecs';
import { axesFrom, gunzip, parseNifti, ReadError } from './volume';

export interface Item {
  role: string;
  blob: Blob;
  label: string; // a safe description for the screen, never the file name
  gaps?: number; // slices that seem to be missing
  sure: boolean; // false when nobody said what kind of image this is, so the doctor is asked
}
export interface Intake {
  task: Task;
  items: Item[];
  found: Found[]; // everything that was read, so more files can be added later
  left: number; // images that found no place
  twice: number; // images that were chosen more than once, and counted once
  words: string; // what the files call the scan. It stays on this computer
  body?: Body;
  slice?: number; // mm between slices
  person?: Person; // from the first file, only to fill in the health file for the doctor
  people: number; // more than one means the files were mixed up
}
export interface Person { code: string; name: string }

interface Slice {
  data: DataSet;
  file: string;
  w: number;
  h: number;
  turn: number[]; // direction of the rows, then of the columns
  place: number[]; // position of the first pixel, in mm
  pixel: [down: number, across: number] | null;
  thick: number;
  slope: number;
  base: number;
  read: () => Promise<Values>;
}
type Values = Uint8Array | Int8Array | Int16Array | Uint16Array;
export interface Found {
  kind: 'volume' | 'picture';
  modality: string; // CT, MR, MG… or empty when the file does not say
  words: string; // file name and series description, used only to guess
  blob: Blob;
  label: string;
  slices: number;
  step?: number; // mm between slices
  gaps?: number;
  mark?: string; // the same for two copies of one image
  look?: Look; // how a brain series looks, for files without a useful name
}
export type Progress = (done: number, total: number) => void;

const isDicom = (b: Uint8Array) => b.length > 132 && b[128] === 68 && b[129] === 73 && b[130] === 67 && b[131] === 77;
const text = (data: DataSet, tag: string) => (data.string(tag) ?? '').trim();
const FLAT = ['MG', 'CR', 'DX', 'RG', 'DR', 'IO', 'PX', 'XR'];

export async function readFiles(files: File[], progress: Progress = () => {}): Promise<Intake> {
  const found: Found[] = [];
  const series = new Map<string, Slice[]>();
  const people = new Map<string, Person>();
  let done = 0;
  for (const file of files) {
    if (++done % 20 === 0) progress(done, files.length);
    if (/^(\.|DICOMDIR$|thumbs\.db$|autorun|.*\.(exe|txt|htm|html|xml|pdf|inf|ini|css|js|dll)$)/i.test(file.name)) continue; // a hospital disc is full of these
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (isDicom(bytes)) {
      let data: DataSet;
      try {
        data = dicomParser.parseDicom(bytes);
      } catch {
        throw new ReadError('broken');
      }
      if (!data.elements.x7fe00010) continue; // reports and other files that hold no image
      const person = personOf(data);
      if (person.code || person.name) people.set((person.code || person.name).toLowerCase(), person);
      const flat = FLAT.includes(text(data, 'x00080060'));
      for (const slice of slicesOf(data, bytes, file.name)) {
        // Images of another size or angle, such as the planning view of a CT, become a stack of their own.
        const key = flat ? `flat ${series.size}` : [text(data, 'x0020000e'), slice.w, slice.h, slice.turn.map((v) => v.toFixed(2))].join('|');
        series.set(key, [...(series.get(key) ?? []), slice]);
      }
    } else if (/\.nii(\.gz)?$/i.test(file.name)) {
      const blob = await cleanNifti(bytes);
      const scan = await parseNifti(await blob.arrayBuffer());
      let low = 0;
      for (let i = 0; i < scan.data.length; i += 997) low = Math.min(low, scan.data[i]! * scan.slope + scan.base);
      found.push({ kind: 'volume', modality: low < -500 ? 'CT' : '', words: file.name, blob, label: scan.dims.join(' × '), slices: Math.min(...scan.dims), step: Math.max(...scan.spacing), look: lookOf(scan) });
    } else if (bytes[0] === 0x89 && bytes[1] === 0x50) {
      found.push({ kind: 'picture', modality: '', words: file.name, blob: new Blob([cleanPng(bytes)], { type: 'image/png' }), label: 'PNG', slices: 1 });
    } else if (bytes[0] === 0xff && bytes[1] === 0xd8) {
      found.push({ kind: 'picture', modality: '', words: file.name, blob: await cleanJpeg(file), label: 'JPEG', slices: 1 });
    } else if (files.length === 1) throw new ReadError('bad-type');
  }
  const stacks = [...series.values()].flatMap(split);
  const largest = Math.max(0, ...stacks.map((s) => s.length));
  for (const slices of stacks) {
    const { data } = slices[0]!;
    const modality = text(data, 'x00080060');
    const words = [...['x0008103e', 'x00181030', 'x00180015', 'x00185101'].map((tag) => text(data, tag)), ...(FLAT.includes(modality) ? [slices[0]!.file] : [])].join(' ');
    if (FLAT.includes(modality)) {
      const [slice] = slices as [Slice];
      found.push({ kind: 'picture', modality, words, blob: await toPng(slice), label: `${slice.w} × ${slice.h}`, slices: 1 });
    } else if (slices.length >= 3 || largest < 3) {
      const { blob, dims, gaps, thick } = await toNifti(slices, progress);
      found.push({ kind: 'volume', modality, words, blob, label: dims.join(' × '), slices: dims[2], step: thick, gaps });
    }
  }
  if (!found.length) throw new ReadError('bad-type');
  await Promise.all(found.map(async (f) => { f.mark = await markOf(f.blob); }));
  const single = once(found);
  return { ...sort(single), twice: found.length - single.length, person: [...people.values()][0], people: people.size };
}

async function markOf(blob: Blob): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Leaves out second copies of the same image. A model must never read one image as two different ones. */
export const once = (found: Found[]): Found[] => found.filter((f, i) => !f.mark || found.findIndex((o) => o.mark === f.mark) === i);

const CHARSETS: Record<string, string> = { 'ISO_IR 192': 'utf-8', 'ISO_IR 127': 'iso-8859-6', 'ISO_IR 100': 'windows-1252' };

/** Reads the number and the name on the file. A DICOM name is written Last^First^Middle, sometimes in two alphabets. */
export function personOf(data: DataSet): Person {
  const field = data.elements.x00100010;
  const bytes = field ? data.byteArray.subarray(field.dataOffset, field.dataOffset + field.length) : new Uint8Array();
  const whole = new TextDecoder(CHARSETS[text(data, 'x00080005').split('\\').pop()!.trim()] ?? 'utf-8').decode(bytes as Uint8Array<ArrayBuffer>);
  const [last = '', first = '', middle = ''] = (whole.split('=').find((part) => part.trim()) ?? '').replaceAll('\0', '').split('^').map((part) => part.trim());
  const code = text(data, 'x00100020').replace(/[^\p{L}\p{N}._/-]/gu, '').slice(0, 40);
  return { code, name: [first, middle, last].filter(Boolean).join(' ').replaceAll('\uFFFD', '').slice(0, 80) };
}

const depth = (s: Slice): number => {
  const [r, c] = [s.turn.slice(0, 3), s.turn.slice(3)] as [number[], number[]];
  return s.place[0]! * (r[1]! * c[2]! - r[2]! * c[1]!) + s.place[1]! * (r[2]! * c[0]! - r[0]! * c[2]!) + s.place[2]! * (r[0]! * c[1]! - r[1]! * c[0]!);
};

/** One series can hold the same slices several times, for example before and after contrast. Each round becomes its own stack. */
function split(slices: Slice[]): Slice[][] {
  const seen = new Map<string, number>();
  const rounds: Slice[][] = [];
  for (const slice of [...slices].sort((a, b) => Number(text(a.data, 'x00200013')) - Number(text(b.data, 'x00200013')))) {
    const key = depth(slice).toFixed(2);
    const round = seen.get(key) ?? 0;
    seen.set(key, round + 1);
    (rounds[round] ??= []).push(slice);
  }
  return rounds;
}

export function guessTask(found: Pick<Found, 'kind' | 'words' | 'modality' | 'look'>[]): Task {
  const words = found.map((f) => f.words).join(' ');
  const has = (modality: string) => found.some((f) => f.modality === modality);
  if (has('CT')) return 'ct';
  if (has('MG')) return 'mammogram';
  if (found.every((f) => f.kind === 'picture')) return /mammo|breast|\bcc\b|mlo/i.test(words.replace(/_/g, ' ')) && !has('CR') && !has('DX') ? 'mammogram' : 'xray';
  if (/lumb|lsp|l-?s\b|l.?spine/i.test(words)) return 'lumbar_mri';
  if (/brain|head|flair|t1.?(c|gd|ce)\b|glio|brats/i.test(words.replace(/_/g, ' '))) return 'brain_mri';
  return looksLikeBrain(found.map((f) => f.look)) ? 'brain_mri' : 'mri';
}

export function guessRole(task: Task, words: string): string | null {
  if (task === 'lumbar_mri') return 't2';
  if (task === 'mammogram') return /mlo/i.test(words) ? 'mlo' : /cc/i.test(words) ? 'cc' : null;
  if (task !== 'brain_mri') return null;
  if (/flair/i.test(words)) return 'flair';
  if (/t1.?(c|gd|\+|post)|t1.*(contrast|gad|post)|post.*t1/i.test(words)) return 't1c';
  if (/t2/i.test(words)) return 't2';
  if (/t1/i.test(words)) return 't1';
  return null;
}

/** Gives every image its place. What the doctor chose comes first, then what the file says, then how the image looks. The last
 *  one is only a guess, so the doctor is asked about it. `used` are places that already hold an image. The images stay in the
 *  order they came in, so nothing jumps on the screen when a kind is changed. */
export function sort(found: Found[], task = guessTask(found), chosen = new Map<Blob, string>(), used: string[] = []): Intake {
  const kind = TASKS[task].volume ? 'volume' : 'picture';
  const fits = found.filter((f) => f.kind === kind).sort((a, b) => b.slices - a.slices);
  const free = Object.keys(TASKS[task].roles).filter((role) => !used.includes(role));
  const take = (role: string | null) => {
    const at = role ? free.indexOf(role) : -1;
    return at >= 0 ? free.splice(at, 1)[0]! : null;
  };
  const mine = fits.map((f) => take(chosen.get(f.blob) ?? null));
  const first = fits.map((f, i) => mine[i] ?? take(guessRole(task, f.words)));
  const seen = task === 'brain_mri' && first.every((r) => !r) && fits.every((f) => f.look) ? guessSequences(fits.map((f) => f.look!)) : null;
  const guessed = fits.map((_, i) => first[i] ?? take(seen?.[i] ?? null));
  const all = fits.map((f, i) => ({ role: guessed[i] ?? free.shift() ?? '', blob: f.blob, label: f.label, gaps: f.gaps, sure: Boolean(first[i]) || !TASKS[task].sorted }));
  const words = found.map((f) => f.words).join(' ');
  const items = all.filter((i) => i.role);
  return { task, found, twice: 0, items, left: all.filter((i) => !i.role).length, words, body: bodyOf(task, words), slice: fits[0]?.step, people: 0 };
}

async function pack(bytes: Uint8Array<ArrayBuffer>, format: CompressionFormat): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream(format))).arrayBuffer());
}

/** Empties the free-text fields of a NIfTI header, where software sometimes writes names. */
export async function cleanNifti(input: Uint8Array<ArrayBuffer>): Promise<Blob> {
  const bytes = input[0] === 0x1f ? new Uint8Array(await gunzip(input)) : input.slice();
  const view = new DataView(bytes.buffer);
  if (bytes.length < 352 || (view.getInt32(0, true) !== 348 && view.getInt32(0, false) !== 348)) throw new ReadError('not-nifti');
  const start = Math.min(bytes.length, Math.max(352, view.getFloat32(108, view.getInt32(0, true) === 348)));
  bytes.fill(0, 4, 39);
  bytes.fill(0, 148, 252);
  bytes.fill(0, 328, 344);
  bytes.fill(0, 348, start);
  return new Blob([await pack(bytes, 'gzip')]);
}

/** Keeps only the parts of a PNG that hold the picture. */
export function cleanPng(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const keep: Uint8Array[] = [bytes.subarray(0, 8)];
  for (let at = 8; at + 12 <= bytes.length; ) {
    const length = view.getUint32(at);
    const name = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    if (['IHDR', 'PLTE', 'tRNS', 'pHYs', 'IDAT', 'IEND'].includes(name)) keep.push(bytes.subarray(at, at + 12 + length));
    at += 12 + length;
  }
  return join(keep);
}

async function cleanJpeg(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0);
  return canvas.convertToBlob({ type: 'image/png' });
}

function join(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

const numbers = (data: DataSet | undefined, tag: string) => (data?.string(tag) ?? '').split('\\').filter((part) => part.trim()).map(Number).filter((n) => !Number.isNaN(n));

/** One DICOM file usually holds one slice. The newer kind holds all of them, each with its own position. */
function slicesOf(data: DataSet, bytes: Uint8Array, file: string): Slice[] {
  const [h, w] = [data.uint16('x00280010') ?? 0, data.uint16('x00280011') ?? 0];
  if (!w || !h) throw new ReadError('broken');
  const colors = data.uint16('x00280002') ?? 1;
  if (colors !== 1) throw new ReadError('color');
  const frames = Number(data.string('x00280008') ?? 1) || 1;
  const wide = (data.uint16('x00280100') ?? 16) === 16;
  const signed = data.uint16('x00280103') === 1;
  const syntax = text(data, 'x00020010') || '1.2.840.10008.1.2';
  const shared = data.elements.x52009229?.items?.[0]?.dataSet;
  const each = data.elements.x52009230?.items;
  const inside = (frame: number, group: string) => each?.[frame]?.dataSet?.elements[group]?.items?.[0]?.dataSet ?? shared?.elements[group]?.items?.[0]?.dataSet;

  return Array.from({ length: frames }, (_, k) => {
    const either = (group: string, tag: string) => {
      const own = numbers(inside(k, group), tag);
      return own.length ? own : numbers(data, tag);
    };
    const turn = either('x00209116', 'x00200037');
    const place = either('x00209113', 'x00200032');
    const gap = either('x00289110', 'x00280030');
    const flat = numbers(data, 'x00181164'); // X-rays give the size at the detector
    const pixel = gap.length === 2 ? gap : flat.length === 2 ? flat : null;
    const thick = either('x00289110', 'x00180088')[0] ?? either('x00289110', 'x00180050')[0] ?? 1;
    return {
      data, file, w, h,
      turn: turn.length === 6 ? turn : [1, 0, 0, 0, 1, 0],
      place: place.length === 3 ? place : [0, 0, (Number(data.string('x00200013') ?? 0) + k) * thick],
      pixel: pixel as Slice['pixel'],
      thick,
      slope: either('x00289145', 'x00281053')[0] || 1,
      base: either('x00289145', 'x00281052')[0] ?? 0,
      read: () => decode(data, bytes, k, frames, { w, h, wide, signed, syntax }),
    };
  });
}

async function decode(data: DataSet, bytes: Uint8Array, frame: number, frames: number, { w, h, wide, signed, syntax }: { w: number; h: number; wide: boolean; signed: boolean; syntax: string }): Promise<Values> {
  const element = data.elements.x7fe00010!;
  const count = w * h;
  let values: Values;
  if (syntax === '1.2.840.10008.1.2' || syntax === '1.2.840.10008.1.2.1') {
    const length = count * (wide ? 2 : 1);
    if (element.length < length * (frame + 1)) throw new ReadError('broken');
    const copy = bytes.slice(element.dataOffset + length * frame, element.dataOffset + length * (frame + 1));
    values = !wide ? copy : signed ? new Int16Array(copy.buffer) : new Uint16Array(copy.buffer);
  } else {
    const kind = syntax.replace('1.2.840.10008.1.2.', '');
    if (!['5', '4.50', '4.57', '4.70', '4.80', '4.81', '4.90', '4.91'].includes(kind) || !element.fragments?.length) throw new ReadError('compressed');
    const whole = frames === 1 || element.basicOffsetTable?.length === frames;
    const offsets = element.basicOffsetTable?.length === frames ? element.basicOffsetTable : null;
    const part = (offsets
      ? dicomParser.readEncapsulatedImageFrame(data, element, frame)
      : whole
        ? dicomParser.readEncapsulatedPixelDataFromFragments(data, element, 0, element.fragments.length)
        : dicomParser.readEncapsulatedPixelDataFromFragments(data, element, frame)) as Uint8Array<ArrayBuffer>;
    const image =
      kind === '5' ? decodeRle(part, w, h, wide, signed)
      : kind === '4.50' ? await decodeJpeg(part)
      : kind === '4.57' || kind === '4.70' ? await decodeLossless(part, wide, signed, w, h)
      : kind.startsWith('4.8') ? await decodeJpegLs(part)
      : await decodeJ2k(part);
    if (image.values.length !== count) throw new ReadError('broken');
    values = image.values;
    // JPEG-LS cannot say that numbers may be negative, so the DICOM header decides.
    if (signed && values instanceof Uint16Array) values = new Int16Array(values.buffer, values.byteOffset, count);
    if (signed && values instanceof Uint8Array) values = new Int8Array(values.buffer, values.byteOffset, count);
  }
  // Some machines store 12 bits and leave other information in the rest.
  const bits = data.uint16('x00280101') ?? 16;
  const high = data.uint16('x00280102') ?? bits - 1;
  if (wide && values.BYTES_PER_ELEMENT === 2 && bits < 16) {
    const [up, down] = [15 - high, 16 - bits];
    for (let i = 0; i < values.length; i++) values[i] = signed ? (values[i]! << (16 + up)) >> (16 + down) : ((values[i]! << up) & 0xffff) >> down;
  }
  return values;
}

/** Stacks the slices of one series into a single volume, with the numbers unchanged. */
async function toNifti(slices: Slice[], progress: Progress): Promise<{ blob: Blob; dims: [number, number, number]; gaps: number; thick: number }> {
  const first = slices[0]!;
  const [r, c] = [first.turn.slice(0, 3), first.turn.slice(3)] as [number[], number[]];
  const normal = [r[1]! * c[2]! - r[2]! * c[1]!, r[2]! * c[0]! - r[0]! * c[2]!, r[0]! * c[1]! - r[1]! * c[0]!];
  // The stack runs towards the left, the back or the feet, the way the viewer reads it.
  const main = normal.map(Math.abs).indexOf(Math.max(...normal.map(Math.abs)));
  const sign = (normal[main]! >= 0 ? 1 : -1) * (main === 2 ? -1 : 1);
  const sorted = [...slices].sort((a, b) => (depth(a) - depth(b)) * sign);
  const steps = sorted.slice(1).map((s, i) => Math.abs(depth(s) - depth(sorted[i]!)));
  const thick = steps.length ? [...steps].sort((a, b) => a - b)[steps.length >> 1]! || first.thick : first.thick;
  const gaps = steps.reduce((n, s) => n + Math.max(0, Math.round(s / thick) - 1), 0);
  const { w, h } = first;
  const n = sorted.length;
  const count = w * h * n;
  if (count > 260_000_000) throw new ReadError('too-large');
  const whole = sorted.every((s) => Number.isInteger(s.slope) && Number.isInteger(s.base));
  const [down, across] = first.pixel ?? [1, 1];
  const origin = sorted[0]!.place;
  // A tilted CT stack leans to one side, so the real step between slices is used and not only its direction.
  const last = sorted.at(-1)!.place;
  const step = n > 1 ? last.map((v, i) => (v - origin[i]!) / (n - 1)) : normal.map((v) => v * sign * thick);
  const straight = normal.map((v) => v * sign * thick);
  const through = gaps ? straight : step;

  const fill = async (out: Int16Array | Float32Array): Promise<boolean> => {
    for (let k = 0; k < n; k++) {
      const { slope, base, read } = sorted[k]!;
      const values = await read();
      const start = k * w * h;
      for (let i = 0; i < values.length; i++) {
        const v = values[i]! * slope + base;
        if (out instanceof Int16Array && (v > 32767 || v < -32768)) return false;
        out[start + i] = v;
      }
      if (k % 8 === 7) {
        progress(k + 1, n);
        await new Promise((done) => setTimeout(done));
      }
    }
    return true;
  };
  let bytes = new Uint8Array(352 + count * (whole ? 2 : 4));
  let short = whole;
  if (short && !(await fill(new Int16Array(bytes.buffer, 352, count)))) {
    short = false;
    bytes = new Uint8Array(352 + count * 4);
  }
  if (!short) await fill(new Float32Array(bytes.buffer, 352, count));

  const view = new DataView(bytes.buffer);
  view.setInt32(0, 348, true);
  [3, w, h, n, 1, 1, 1, 1].forEach((v, i) => view.setInt16(40 + i * 2, v, true));
  view.setInt16(70, short ? 4 : 16, true);
  view.setInt16(72, short ? 16 : 32, true);
  [1, across, down, thick].forEach((v, i) => view.setFloat32(76 + i * 4, v, true));
  view.setFloat32(108, 352, true);
  view.setFloat32(112, 1, true);
  view.setUint8(123, 2); // millimetres
  const [center, width] = [numbers(first.data, 'x00281050')[0], numbers(first.data, 'x00281051')[0]];
  if (center !== undefined && width && width > 1) {
    view.setFloat32(124, center + width / 2, true);
    view.setFloat32(128, center - width / 2, true);
  }
  view.setInt16(254, 1, true);
  // DICOM counts towards left and back, NIfTI towards right and front, so two rows change sign.
  const columns = [r.map((v) => v * across), c.map((v) => v * down), through, origin];
  if (!axesFrom(columns.slice(0, 3))) throw new ReadError('broken');
  for (let row = 0; row < 3; row++) columns.forEach((column, i) => view.setFloat32(280 + row * 16 + i * 4, column[row]! * (row < 2 ? -1 : 1), true));
  bytes.set([0x6e, 0x2b, 0x31, 0], 344);
  return { blob: new Blob([await pack(bytes, 'gzip')]), dims: [w, h, n], gaps, thick };
}

/** Writes one X-ray as a 16-bit PNG, with dark air and bright tissue. */
async function toPng(slice: Slice): Promise<Blob> {
  const { w, h, pixel, data } = slice;
  const values = await slice.read();
  let min = Infinity;
  let max = -Infinity;
  for (const v of values) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  const flip = text(data, 'x00280004') === 'MONOCHROME1';
  const scale = 65535 / (max - min || 1);
  const raw = new Uint8Array(h * (1 + w * 2));
  const view = new DataView(raw.buffer);
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i++) {
      const v = Math.round((values[i]! - min) * scale);
      view.setUint16(y * (1 + w * 2) + 1 + x * 2, flip ? 65535 - v : v);
    }
  const header = new Uint8Array(13);
  new DataView(header.buffer).setUint32(0, w);
  new DataView(header.buffer).setUint32(4, h);
  header.set([16, 0, 0, 0, 0], 8);
  const size = new Uint8Array(9);
  if (pixel) {
    new DataView(size.buffer).setUint32(0, Math.round(1000 / pixel[1]));
    new DataView(size.buffer).setUint32(4, Math.round(1000 / pixel[0]));
    size[8] = 1;
  }
  return new Blob([join([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), ...(pixel ? [chunk('pHYs', size)] : []), chunk('IDAT', await pack(raw, 'deflate')), chunk('IEND', new Uint8Array(0))])], { type: 'image/png' });
}

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});

function chunk(name: string, body: Uint8Array): Uint8Array {
  const out = new Uint8Array(body.length + 12);
  const view = new DataView(out.buffer);
  view.setUint32(0, body.length);
  out.set([...name].map((c) => c.charCodeAt(0)), 4);
  out.set(body, 8);
  let crc = 0xffffffff;
  for (let i = 4; i < out.length - 4; i++) crc = TABLE[(crc ^ out[i]!) & 0xff]! ^ (crc >>> 8);
  view.setUint32(out.length - 4, (crc ^ 0xffffffff) >>> 0);
  return out;
}
