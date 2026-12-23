import { expect, test } from 'vitest';
import { guessSequences, lookOf, looksLikeBrain } from '~/lib/sequence';

/** A made-up brain: white matter, grey matter, water, and a small spot that takes up the contrast. */
const TISSUE = { t1: [1000, 700, 200, 650], t1c: [1010, 720, 210, 2600], t2: [300, 450, 1500, 900], flair: [500, 650, 150, 900] };
const scan = (kind: keyof typeof TISSUE, dims = [40, 40, 20]) => {
  const data = new Float32Array(dims[0]! * dims[1]! * dims[2]!);
  for (let i = 0; i < data.length; i++) {
    if (i % 5 > 1) continue; // more than half of the picture is empty
    const place = (i * 7919) % 100;
    data[i] = TISSUE[kind][place < 48 ? 0 : place < 88 ? 1 : place < 98 ? 2 : 3]! + ((i * 31) % 40);
  }
  return lookOf({ dims, data, slope: 1, base: 0 });
};

test('four brain series without names are told apart in any order', () => {
  for (const order of [['t1', 't1c', 't2', 'flair'], ['flair', 't2', 't1c', 't1'], ['t2', 't1', 'flair', 't1c']] as const) {
    const looks = order.map((kind) => scan(kind));
    expect(looksLikeBrain(looks)).toBe(true);
    expect(guessSequences(looks)).toEqual([...order]);
  }
});

test('nothing is guessed when the series cannot be compared', () => {
  expect(guessSequences([scan('t1'), scan('t2')])).toBeNull();
  expect(guessSequences([scan('t1'), scan('t1c'), scan('t2'), scan('flair', [40, 40, 10])])).toBeNull();
  expect(looksLikeBrain([scan('t1'), scan('t2'), undefined, scan('flair')])).toBe(false);
});
