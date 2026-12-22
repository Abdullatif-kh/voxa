/** Opens compressed scan slices. Each decoder is only downloaded when a file needs it. */
import { ReadError } from './volume';

export interface Decoded {
  width: number;
  height: number;
  values: Uint8Array | Int8Array | Int16Array | Uint16Array;
}

interface Frame { width: number; height: number; bitsPerSample: number; componentCount: number; isSigned: boolean }
interface Decoder { getEncodedBuffer(size: number): Uint8Array; getDecodedBuffer(): Uint8Array; getFrameInfo(): Frame; decode(): void; delete(): void }
type Module = Record<'J2KDecoder' | 'JpegLSDecoder', new () => Decoder>;
type Factory = (options: { locateFile: () => string }) => Promise<Module>;

let j2k: Promise<Module> | undefined;
let jls: Promise<Module> | undefined;
const start = async (code: Promise<{ default: unknown }>, wasm: Promise<{ default: string }>) => {
  const [factory, url] = await Promise.all([code, wasm]);
  return (factory.default as Factory)({ locateFile: () => url.default });
};

function use(Kind: new () => Decoder, bytes: Uint8Array): Decoded {
  const decoder = new Kind();
  try {
    decoder.getEncodedBuffer(bytes.length).set(bytes);
    decoder.decode();
    const { width, height, bitsPerSample, componentCount, isSigned } = decoder.getFrameInfo();
    if (componentCount !== 1) throw new ReadError('color');
    const copy = decoder.getDecodedBuffer().slice();
    const values = bitsPerSample <= 8 ? (isSigned ? new Int8Array(copy.buffer) : copy) : isSigned ? new Int16Array(copy.buffer) : new Uint16Array(copy.buffer);
    return { width, height, values };
  } finally {
    decoder.delete();
  }
}

export async function decodeJ2k(bytes: Uint8Array): Promise<Decoded> {
  j2k ??= start(import('@cornerstonejs/codec-openjpeg/decodewasmjs'), import('@cornerstonejs/codec-openjpeg/decodewasm?url'));
  return use((await j2k).J2KDecoder, bytes);
}

export async function decodeJpegLs(bytes: Uint8Array): Promise<Decoded> {
  jls ??= start(import('@cornerstonejs/codec-charls/decodewasmjs'), import('@cornerstonejs/codec-charls/decodewasm?url'));
  return use((await jls).JpegLSDecoder, bytes);
}

export async function decodeLossless(bytes: Uint8Array<ArrayBuffer>, wide: boolean, signed: boolean, width: number, height: number): Promise<Decoded> {
  const { Decoder } = await import('jpeg-lossless-decoder-js');
  const copy = bytes.slice();
  const out = new Decoder().decompress(copy.buffer, 0, copy.length);
  return { width, height, values: !wide ? new Uint8Array(out) : signed ? new Int16Array(out) : new Uint16Array(out) };
}

/** Ordinary 8-bit JPEG, which the browser already knows. */
export async function decodeJpeg(bytes: Uint8Array<ArrayBuffer>): Promise<Decoded> {
  const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }));
  const { width, height } = bitmap;
  const context = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!;
  context.drawImage(bitmap, 0, 0);
  const rgba = context.getImageData(0, 0, width, height).data;
  return { width, height, values: Uint8Array.from({ length: width * height }, (_, i) => rgba[i * 4]!) };
}

/** DICOM RLE: one compressed run of bytes for the high half of each number, then one for the low half. */
export function decodeRle(bytes: Uint8Array, width: number, height: number, wide: boolean, signed: boolean): Decoded {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = width * height;
  const planes = view.getUint32(0, true);
  if (planes !== (wide ? 2 : 1)) throw new ReadError('color');
  const out = new Uint8Array(count * planes);
  for (let p = 0; p < planes; p++) {
    let at = view.getUint32(4 + p * 4, true);
    const end = p + 1 < planes ? view.getUint32(8 + p * 4, true) : bytes.length;
    let i = 0;
    const put = (v: number) => { if (i < count) out[i++ * planes + (planes - 1 - p)] = v; };
    while (at < end && i < count) {
      const n = view.getInt8(at++);
      if (n >= 0) for (let k = 0; k <= n; k++) put(bytes[at++]!);
      else if (n !== -128) {
        for (let k = 0; k < 1 - n; k++) put(bytes[at]!);
        at++;
      }
    }
  }
  return { width, height, values: !wide ? out : signed ? new Int16Array(out.buffer) : new Uint16Array(out.buffer) };
}
