import { beforeAll, expect, test, vi } from 'vitest';

vi.stubGlobal('document', { documentElement: { lang: 'en', dir: 'ltr' }, addEventListener: () => {}, querySelectorAll: () => [] });
type Marks = typeof import('~/client/marks');
let marks: Marks;
beforeAll(async () => { marks = await import('~/client/marks'); });

/** A 20 × 20 slice with pixels of 0.5 × 2 mm. The left half holds 10 and the right half 30. */
const slice = { w: 20, h: 20, stepX: 0.5, stepY: 2, sized: true, value: (x: number) => (x < 10 ? 10 : 30) } as never;

test('length uses the real size of the pixels', () => expect(marks.describe('length', [[0, 0], [30, 40]], slice, '')).toBe('50.0 mm'));
test('length says pixels when the file gives no size', () => expect(marks.describe('length', [[0, 0], [3, 4]], { ...(slice as object), sized: false } as never, '')).toBe('5.0 px'));
test('angle is measured at the middle point', () => expect(marks.describe('angle', [[0, 10], [0, 0], [10, 0]], slice, '')).toBe('90.0°'));
test('value reads the pixel under the point', () => expect(marks.describe('point', [[6, 3]], slice, 'HU')).toBe('30.0 HU'));
test('area gives the size, the mean and the spread', () => {
  const stats = marks.ovalStats(slice, [0, 0], [10, 40]);
  expect(stats.area).toBeCloseTo(Math.PI * 5 * 20);
  expect(stats.mean).toBeCloseTo(20);
  expect(stats.deviation).toBeCloseTo(10);
  expect([stats.min, stats.max]).toEqual([10, 30]);
});
