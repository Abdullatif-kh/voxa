import { expect, test } from 'vitest';
import { nextVersion } from '../../tools/version.mjs';

test.each([
  ['1.4.2', 'patch', '1.4.3'], ['1.4.2', 'minor', '1.5.0'], ['1.4.2', 'major', '2.0.0'], ['1.9.0', 'minor', '1.10.0'],
  ['1.4.2', '1.5.0-rc.1', '1.5.0-rc.1'], ['1.5.0-rc.1', '1.5.0-rc.2', '1.5.0-rc.2'], ['1.5.0-rc.2', '1.5.0', '1.5.0'],
  ['1.4.2', '1.5.0-sara.1', '1.5.0-sara.1'],
])('after %s, %s gives %s', (now, wanted, next) => expect(nextVersion(now, wanted)).toBe(next));

test.each([['1.4.2', '1.7.0'], ['1.4.2', '1.4.2'], ['1.4.2', '1.4.1'], ['1.4.2', '1.5'], ['1.4.2', '01.5.0'], ['1.5.0-rc.1', 'minor'], ['1.5.0-rc.1', '1.5.0-rc.3']])(
  'after %s, %s is refused', (now, wanted) => expect(() => nextVersion(now, wanted)).toThrow());
