import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import type { ModelResult } from '~/lib/contract';
import { findingOf } from '~/lib/summary';
import { examOf, RECORDED, TASKS, titleOf, type Task } from '~/lib/tasks';

const saved = (task: Task, id: string) => JSON.parse(readFileSync(`public/samples/${TASKS[task].sample}/${id}.json`, 'utf8')) as ModelResult;

test.each(Object.entries(RECORDED).flatMap(([task, r]) => r.variants.map((v) => [task as Task, v.id, v.finding] as const)))('the list says what the saved result of %s, %s found', (task, id, finding) => {
  expect(findingOf(task, saved(task, id), task === 'ct' ? 'chest' : '')).toEqual(finding);
});

test('a scan of any part of the body is named after that part', () => {
  expect(examOf('ct', 'chest')).toEqual(['Chest CT', 'أشعة مقطعية للصدر']);
  expect(examOf('ct')).toEqual(TASKS.ct.name);
  expect(examOf('brain_mri', 'head')).toEqual(TASKS.brain_mri.name);
  expect(titleOf('xray', 'X-ray', 'limb')[1]).toBe('أشعة سينية للأطراف');
  expect(titleOf('ct', 'Follow-up', 'chest')).toEqual(['Follow-up', 'Follow-up']);
});

test('an X-ray names two findings and counts the rest', () => {
  const score = (key: string, value: number) => ({ key, label: key, value });
  const result = { model: { name: 'TorchXRayVision', version: '1', variant: 'standard' }, scores: [score('effusion', 0.8), score('mass', 0.7), score('nodule', 0.6), score('hernia', 0.1)], measurements: [], grades: [] } as ModelResult;
  expect(findingOf('xray', result)).toEqual(['Fluid around the lung, Mass, and 1 more', 'سوائل حول الرئة، كتلة، وعلامة أخرى']);
  expect(findingOf('xray', { ...result, scores: [score('mass', 0.2)] })[0]).toBe('Nothing was found to review');
});
