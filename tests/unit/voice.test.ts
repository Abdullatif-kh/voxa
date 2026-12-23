import { expect, test } from 'vitest';
import { gapFor, insertAt } from '~/lib/words';

test('spoken words get one space on each side', () => {
  expect(insertAt('The lungs', 9, 9, ' are clear')).toEqual({ text: 'The lungs are clear', at: 19 });
  expect(insertAt('الصدر طبيعي', 5, 5, 'سليم').text).toBe('الصدر سليم طبيعي');
  expect(insertAt('No mass.', 7, 7, 'or nodule').text).toBe('No mass or nodule.');
  expect(insertAt('', 0, 0, ' طبيعي ').text).toBe('طبيعي');
});

test('selected text is replaced', () => {
  expect(insertAt('Impression\n[Write your conclusion]', 11, 34, 'Normal').text).toBe('Impression\nNormal');
});

test('the words go to the empty part, unless the doctor put the cursor elsewhere', () => {
  const text = 'Findings\n[a]\nImpression\n[b]';
  expect(gapFor(text, 0, 0, false)).toEqual([9, 12]);
  expect(gapFor(text, 25, 25, true)).toEqual([24, 27]);
  expect(gapFor(text, 3, 3, true)).toBeNull();
  expect(gapFor(text, 0, 5, false)).toBeNull();
  expect(gapFor('No gap', 0, 0, false)).toBeNull();
});
