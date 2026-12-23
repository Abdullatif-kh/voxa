import { describe, expect, test } from 'vitest';
import { bodyOf, recommend, type Offer } from '~/lib/recommend';

const offer = (id: string, more: Partial<Offer> = {}): Offer => ({ id, name: id, required: ['s1'], variants: [{ id: 'full', name: 'Full', description: '' }], fits: {}, answers: 0, agree: 0, ...more });
const ct = { task: 'ct' as const, roles: ['s1'], body: 'chest' as const, slice: 1.25 };
const best = (offers: Offer[], scan: Parameters<typeof recommend>[1] = ct) => recommend(offers, scan).find((c) => c.state === 'recommended')?.value;

describe('the recommended model', () => {
  test('is the one made for this part of the body', () => {
    const list = recommend([offer('liver', { fits: { body: ['abdomen'] } }), offer('any'), offer('lung', { fits: { body: ['chest'] } })], ct);
    expect(list.map((c) => [c.value, c.state])).toEqual([['lung|full', 'recommended'], ['any|full', 'fits'], ['liver|full', 'no']]);
  });
  test('has every series it needs', () => {
    const scan = { task: 'brain_mri' as const, roles: ['t1c', 'flair'], body: 'head' as const };
    const [first] = recommend([offer('tumour', { required: ['t1c', 't1', 't2', 'flair'] })], scan);
    expect(first!.state).toBe('no');
    expect(first!.why![0]).toBe('Also needs: T1, T2');
  });
  test('is not one that needs thinner slices', () => {
    const thin = offer('thin', { fits: { body: ['chest'], max_slice_mm: 2.5 } });
    expect(best([thin])).toBe('thin|full');
    expect(best([thin], { ...ct, slice: 5 })).toBeUndefined();
    expect(best([thin, offer('any')], { ...ct, slice: 5 })).toBe('any|full');
  });
  test('follows the answers of the doctors, but only after ten of them', () => {
    const a = offer('a', { fits: { body: ['chest'] }, answers: 9, agree: 0 });
    const b = offer('b', { fits: { body: ['chest'] } });
    expect(best([a, b])).toBe('a|full');
    expect(best([{ ...a, answers: 10 }, b])).toBe('b|full');
    expect(best([b, { ...a, answers: 40, agree: 36 }])).toBe('a|full');
    expect(best([{ ...a, answers: 40, agree: 10 }])).toBeUndefined(); // a model the doctors reject is never recommended
  });
  test('is the version its maker chose, and only one', () => {
    const two = offer('two', { variants: [{ id: 'full', name: 'Full', description: '' }, { id: 'fast', name: 'Fast', description: '' }] });
    expect(recommend([two], ct).map((c) => c.state)).toEqual(['recommended', 'fits']);
    expect(recommend([], ct)).toEqual([]);
  });
});

test('the part of the body is read from the words in the file', () => {
  for (const [words, body] of [['CT THORAX^HRCT', 'chest'], ['Liver 3 phase', 'abdomen'], ['L-S SPINE', 'spine'], ['Brain_plain', 'head'], ['protocol 7', undefined]] as const) expect(bodyOf('ct', words)).toBe(body);
  expect(bodyOf('mammogram', '')).toBe('breast');
});
