import { expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { Result } from '~/lib/contract';
import { translator } from '~/lib/i18n';
import { draftReport, headline } from '~/lib/summary';
import { TASKS, titleOf, type Task } from '~/lib/tasks';

const en = translator('en');
const ar = translator('ar');
const saved = (path: string) => Result.parse(JSON.parse(readFileSync(`public/samples/${path}.json`, 'utf8')));

test.each([
  ['brain_mri', 'brain/fast'], ['brain_mri', 'brain/careful'], ['brain_mri', 'brain/reference'], ['ct', 'chest/reference'],
  ['mammogram', 'breast/ensemble'], ['mammogram', 'breast/single'], ['lumbar_mri', 'spine/reference'],
] as [Task, string][])('%s: %s follows the contract and has words in both languages', (task, path) => {
  const result = saved(path);
  for (const t of [en, ar]) {
    const { title, text } = headline(task, result, t);
    expect(title.length * text.length).toBeGreaterThan(0);
    expect(`${title}${text}`).not.toMatch(/undefined|NaN/);
  }
});

test('a chest X-ray shows only the findings that reached the cut-off of its own model', () => {
  const result = Result.parse({ model: { name: 'TorchXRayVision', version: '1', variant: 'standard' }, scores: [{ key: 'mass', label: 'Mass', value: 0.61 }, { key: 'effusion', label: 'Effusion', value: 0.2 }] });
  expect(headline('xray', result, ar)).toMatchObject({ title: 'علامة واحدة للمراجعة', alert: true });
  const report = draftReport({ task: 'xray', title: 'X-ray', result, verdict: 'agree', note: '' }, ar);
  expect(report).toContain('كتلة: 61.0 من 100');
  expect(report).not.toContain('سوائل');
  const none = { ...result, scores: result.scores.map((s) => ({ ...s, value: 0.1 })) };
  expect(headline('xray', none, en)).toMatchObject({ title: 'Nothing to review', alert: false });
});

test('a report never repeats a model the doctor disagreed with', () => {
  const result = saved('brain/fast');
  const base = { task: 'brain_mri' as const, title: 'Brain MRI', result, note: 'No mass seen.' };
  expect(draftReport({ ...base, verdict: 'agree' }, en)).toContain('mL');
  const own = draftReport({ ...base, verdict: 'disagree' }, en);
  expect(own).toContain('No mass seen.');
  expect(own).not.toContain('mL');
});

test('a report works without any model, and carries the measurements', () => {
  const text = draftReport({ task: 'ct', title: 'CT', result: null, verdict: null, note: '', marks: [{ where: 'slice 4', text: '6.04 cm²\nMean 22' }] }, en);
  expect(text).toContain('- slice 4: 6.04 cm², Mean 22');
  expect(text).toContain('[Write your findings]');
});

test('a scan keeps its own name, and a default name follows the language', () => {
  expect(ar(titleOf('ct', 'CT scan'))).toBe(TASKS.ct.name[1]);
  expect(ar(titleOf('ct', 'Follow-up'))).toBe('Follow-up');
});
