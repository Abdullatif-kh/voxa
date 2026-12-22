/** Builds small DICOM files, so the tests need no patient data. */
type Value = string | number | number[];
export interface Tags { [tag: string]: [vr: string, value: Value] }

const words = (values: ArrayLike<number>) => new Uint8Array(Uint16Array.from(values).buffer);
const element = (tag: string, vr: string, value: Value | Uint8Array): Uint8Array => {
  let body = value instanceof Uint8Array ? value : typeof value === 'string' ? new TextEncoder().encode(value) : words([value].flat());
  if (body.length % 2) body = Uint8Array.from([...body, vr === 'UI' ? 0 : 32]);
  const long = ['OB', 'OW', 'SQ', 'UN'].includes(vr);
  const out = new Uint8Array((long ? 12 : 8) + body.length);
  const view = new DataView(out.buffer);
  view.setUint16(0, parseInt(tag.slice(0, 4), 16), true);
  view.setUint16(2, parseInt(tag.slice(4), 16), true);
  out.set([...vr].map((c) => c.charCodeAt(0)), 4);
  if (long) view.setUint32(8, body.length, true);
  else view.setUint16(6, body.length, true);
  out.set(body, long ? 12 : 8);
  return out;
};

export function dicom(pixels: Uint8Array, tags: Tags, syntax = '1.2.840.10008.1.2.1'): Uint8Array<ArrayBuffer> {
  const meta = element('00020010', 'UI', syntax);
  const size = new Uint8Array(12);
  new DataView(size.buffer).setUint16(0, 2, true);
  size.set([0x55, 0x4c, 4, 0], 4);
  new DataView(size.buffer).setUint32(8, meta.length, true);
  const parts = [new Uint8Array(128), new TextEncoder().encode('DICM'), size, meta,
    ...Object.entries(tags).sort(([a], [b]) => (a < b ? -1 : 1)).map(([tag, [vr, value]]) => element(tag, vr, value)),
    element('7fe00010', 'OW', pixels)];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

/** One 4 × 3 CT slice at height `z`. Every pixel holds `z`, except a bright one at column 1, row 2. */
export function ctSlice(z: number, extra: Tags = {}): File {
  const pixels = new Int16Array(12).fill(z);
  pixels[2 * 4 + 1] = 1000 + z;
  const tags: Tags = {
    '00080060': ['CS', 'CT'], '0008103e': ['LO', 'CHEST'], '00100010': ['PN', 'SECRET^NAME'], '00100020': ['LO', '1098442317'],
    '0020000e': ['UI', '1.2.3'], '00200013': ['IS', String(z)],
    '00200032': ['DS', `10\\20\\${z}`], '00200037': ['DS', '1\\0\\0\\0\\1\\0'], '00280030': ['DS', '0.5\\0.8'], '00180050': ['DS', '5'],
    '00280002': ['US', 1], '00280010': ['US', 3], '00280011': ['US', 4], '00280100': ['US', 16], '00280101': ['US', 16], '00280102': ['US', 15], '00280103': ['US', 1],
    '00281052': ['DS', '-24'], '00281053': ['DS', '1'], '00281050': ['DS', '40'], '00281051': ['DS', '400'], ...extra,
  };
  return new File([dicom(new Uint8Array(pixels.buffer), tags)], `SECRET-${z}.dcm`);
}
