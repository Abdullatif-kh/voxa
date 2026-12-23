/** Runs an open model away from the page, so the page stays quick while it works. */
import * as ort from 'onnxruntime-web/wasm';
import { ORT_VERSION, OPEN_MODELS, type Reader } from '~/lib/open-models';
import { brainBox, CHEST, chestInput, longest, normalize, sideOf } from '~/lib/reading';
import type { ModelResult } from '~/lib/contract';
import { reorient, type Axes, type Volume } from './volume';

export interface Job { reader: Reader; variant: string; volumes: Volume[]; axes: Axes }
export type News = { step: 'load'; part: number } | { step: 'read'; part: number } | { step: 'done'; result: ModelResult } | { step: 'failed'; reason: string };

const tell = (news: News) => postMessage(news);
const folder = `${location.origin}/ort/${ORT_VERSION}/`;
ort.env.wasm.wasmPaths = { mjs: `${folder}ort-wasm-simd-threaded.mjs`, wasm: `${folder}ort-wasm-simd-threaded.wasm` };
if (!crossOriginIsolated) ort.env.wasm.numThreads = 1;

async function open(reader: Reader): Promise<ort.InferenceSession> {
  const response = await fetch(OPEN_MODELS[reader].file);
  if (!response.ok || !response.body) throw new Error('download');
  const whole = Number(response.headers.get('content-length')) || OPEN_MODELS[reader].megabytes * 1e6;
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  for (const stream = response.body.getReader(); ; ) {
    const { done, value } = await stream.read();
    if (done) break;
    parts.push(value);
    size += value.length;
    tell({ step: 'load', part: Math.min(1, size / whole) });
  }
  return ort.InferenceSession.create(await new Blob(parts).arrayBuffer(), { executionProviders: ['wasm'], enableMemPattern: false });
}

const pack = async (data: Uint8Array<ArrayBuffer>) => {
  const bytes = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
  let text = '';
  for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(text);
};
const round = (v: number, digits: number) => Number(v.toFixed(digits));

async function brain({ variant, volumes, axes }: Job): Promise<ModelResult> {
  // The network learned from scans stored right, front, head. The viewer keeps them the other way round.
  const scans = volumes.map((v) => reorient(v, 'LPI', 'RAS'));
  const { dims, spacing } = scans[0]!;
  if (scans.some((s) => s.dims.some((d, i) => d !== dims[i]))) throw new Error('different_sizes');
  const channels = scans.map((s) => normalize(s.data, s.slope, s.base));
  const mask = new Uint8Array(dims[0] * dims[1] * dims[2]);
  const box = brainBox(channels, dims);
  if (box) {
    const [w, h, n] = box.size;
    const count = w * h * n;
    // One mirrored copy is made for each of the eight ways, or none for the fast version.
    const ways = variant === 'careful' ? [0, 1, 2, 3, 4, 5, 6, 7] : [0];
    const at = (way: number, x: number, y: number, z: number) => (way & 4 ? n - 1 - z : z) + n * ((way & 2 ? h - 1 - y : y) + h * (way & 1 ? w - 1 - x : x));
    const total = new Float32Array(count * 3);
    const net = await open('brain');
    for (const [turn, way] of ways.entries()) {
      tell({ step: 'read', part: turn / ways.length });
      const input = new Float32Array(count * 4); // channel, right, front, head: head changes fastest
      channels.forEach((data, c) => {
        for (let x = 0; x < w; x++)
          for (let y = 0; y < h; y++)
            for (let z = 0; z < n; z++) input[c * count + at(way, x, y, z)] = data[(z + box.start[2]) * dims[0] * dims[1] + (y + box.start[1]) * dims[0] + x + box.start[0]]!;
      });
      const { y: answer } = await net.run({ x: new ort.Tensor('float32', input, [1, 4, w, h, n]) });
      const values = answer!.data as Float32Array;
      for (let c = 0; c < 3; c++)
        for (let x = 0; x < w; x++)
          for (let y = 0; y < h; y++)
            for (let z = 0; z < n; z++) total[c * count + at(0, x, y, z)]! += 1 / (1 + Math.exp(-values[c * count + at(way, x, y, z)]!));
      answer!.dispose();
    }
    await net.release();
    const half = ways.length / 2;
    for (let x = 0; x < w; x++)
      for (let y = 0; y < h; y++)
        for (let z = 0; z < n; z++) {
          const i = at(0, x, y, z);
          const value = total[2 * count + i]! > half ? 3 : total[i]! > half ? 2 : total[count + i]! > half ? 1 : 0; // bright part, core, whole
          if (value) mask[(z + box.start[2]) * dims[0] * dims[1] + (y + box.start[1]) * dims[0] + x + box.start[0]] = value;
        }
  }
  const counts = [0, 0, 0, 0];
  for (const v of mask) counts[v]!++;
  const ml = (spacing[0] * spacing[1] * spacing[2]) / 1000;
  const volume = (n: number) => round(n * ml, 1);
  const stored = reorient({ dims, spacing, origin: [0, 0, 0], data: mask }, 'RAS', axes);
  const { name, version } = OPEN_MODELS.brain;
  return {
    model: { name, version, variant }, scores: [], grades: [], place: box ? sideOf(mask, dims, box) : undefined,
    measurements: [
      { key: 'whole', label: 'Whole tumour', value: volume(counts[1]! + counts[2]! + counts[3]!), unit: 'mL' },
      { key: 'enhancing', label: 'Enhancing tumour', value: volume(counts[3]!), unit: 'mL' },
      { key: 'core', label: 'Non-enhancing core', value: volume(counts[2]!), unit: 'mL' },
      { key: 'edema', label: 'Swelling (edema)', value: volume(counts[1]!), unit: 'mL' },
      { key: 'diameter', label: 'Longest enhancing diameter', value: round(longest(mask, dims, spacing, 3), 1), unit: 'mm' },
    ],
    mask: {
      shape: stored.dims, encoding: 'gzip+base64', data: await pack(stored.data as Uint8Array<ArrayBuffer>),
      labels: [{ value: 1, key: 'edema', label: 'Swelling (edema)' }, { value: 2, key: 'core', label: 'Non-enhancing core' }, { value: 3, key: 'enhancing', label: 'Enhancing tumour' }],
    },
  };
}

async function chest({ variant, volumes }: Job): Promise<ModelResult> {
  // Only the first picture is read. A second one is often taken from the side, which the network never saw.
  const { data, dims } = volumes[0]!;
  const input = chestInput(data, dims[0], dims[1], data instanceof Uint16Array ? 16 : 8);
  const net = await open('chest');
  tell({ step: 'read', part: 0 });
  const { y: answer } = await net.run({ x: new ort.Tensor('float32', input, [1, 1, 224, 224]) });
  const values = answer!.data as Float32Array;
  await net.release();
  const { name, version } = OPEN_MODELS.chest;
  const scores = CHEST.map(([key, label], i) => ({ key, label, value: round(Math.min(1, Math.max(0, values[i]!)), 4) })).sort((a, b) => b.value - a.value);
  return { model: { name, version, variant }, scores, measurements: [], grades: [] };
}

onmessage = ({ data }: MessageEvent<Job>) => {
  (data.reader === 'brain' ? brain(data) : chest(data)).then(
    (result) => tell({ step: 'done', result }),
    (error: unknown) => { console.error(error); tell({ step: 'failed', reason: error instanceof Error ? error.message : 'unknown' }); },
  );
};
