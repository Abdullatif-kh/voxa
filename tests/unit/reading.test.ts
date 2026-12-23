/** The steps around the networks must give what models/voxa_models gives. reading.json holds the answers of the Python code. */
import { describe, expect, test } from 'vitest';
import { brainBox, chestInput, longest, normalize, sideOf } from '~/lib/reading';
import python from './reading.json';

const picture = (w: number, h: number) => Uint8Array.from({ length: w * h }, (_, i) => { const [x, y] = [i % w, Math.floor(i / w)]; return (x * x * 3 + y * y * 5 + x * y * 7) % 251; });
const DIMS: [number, number, number] = [40, 36, 30];
const volume = (value: (x: number, y: number, z: number) => number) => Float32Array.from({ length: 40 * 36 * 30 }, (_, i) => value(i % 40, Math.floor(i / 40) % 36, Math.floor(i / 1440)));
const at = (x: number, y: number, z: number) => x + 40 * (y + 36 * z);

test.each(python.chest)('a chest picture of $w by $h is made ready like in Python', ({ w, h, values }) => {
  const small = chestInput(picture(w, h), w, h, 8);
  [[0, 0], [0, 223], [3, 7], [100, 111], [150, 20], [223, 0], [223, 223]].forEach(([j, i], n) => expect(Math.abs(small[j! * 224 + i!]! - values[n]!)).toBeLessThan(0.05));
});
test('a 16-bit picture gives the same input as its 8-bit copy', () => {
  const eight = picture(300, 260);
  expect(chestInput(Uint16Array.from(eight, (v) => v << 8), 300, 260, 16)).toEqual(chestInput(eight, 300, 260, 8));
});

describe('a brain scan', () => {
  const scan = volume((x, y, z) => ((x - 22) ** 2 + (y - 15) ** 2 + (z - 14) ** 2 > 121 ? 0 : (x * 3 + y * 5 + z * 7) % 97));
  test('is cut to the brain like in Python', () => {
    const box = brainBox([scan], DIMS)!;
    expect([box.start, box.size]).toEqual(python.box);
    expect(brainBox([new Float32Array(43200)], DIMS)).toBeNull();
  });
  test('gets the same brightness as in Python', () => {
    const out = normalize(scan);
    [[22, 15, 14], [20, 10, 12], [0, 0, 0], [25, 18, 17]].forEach(([x, y, z], n) => expect(out[at(x!, y!, z!)]).toBeCloseTo(python.norm[n]!, 3));
  });
  test('a tumour is measured like in Python', () => {
    const mask = Uint8Array.from(volume((x, y, z) => Number((x - 20) ** 2 / 64 + (y - 15) ** 2 / 36 + (z - 14) ** 2 / 25 < 1 && x + y < 44)));
    expect(longest(mask, DIMS, [0.9, 1.1, 1], 1)).toBeCloseTo(python.longest, 2);
  });
  test('a tumour is placed on its side', () => {
    const box = { start: [0, 0, 0] as [number, number, number], size: DIMS };
    const spot = (x0: number, y0: number) => Uint8Array.from(volume((x, y) => Number(Math.abs(x - x0) < 3 && Math.abs(y - y0) < 3)));
    expect(sideOf(spot(34, 30), DIMS, box)).toBe('right_front');
    expect(sideOf(spot(5, 5), DIMS, box)).toBe('left_back');
    expect(sideOf(spot(20, 18), DIMS, box)).toBe('middle_centre');
    expect(sideOf(new Uint8Array(43200), DIMS, box)).toBeUndefined();
  });
});
