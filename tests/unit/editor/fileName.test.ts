import * as fc from 'fast-check';
import { expect, test } from 'vitest';
import { fileNameFrom } from '../../../src/editor/files/fileName.ts';

test.each([
  ['girih_ii', 'girih_ii'],
  ['Octagons, 16-gons & more (2)', 'Octagons, 16-gons & more (2)'],
  ['Ψηφιδωτό 八角', 'Ψηφιδωτό 八角'],
  ['star/rosette: 1st', 'star-rosette- 1st'],
  ['a\\b*c?d"e<f>g|h', 'a-b-c-d-e-f-g-h'],
  ['  two   spaces ', 'two spaces'],
  ['.hidden', 'hidden'],
  ['the end...', 'the end'],
  ['version 1.2', 'version 1.2'],
  ['con', 'con-'],
  ['LPT1.old', 'LPT1-.old'],
  ['console', 'console'],
  ['', ''],
  [' . ', ''],
])('%j becomes %j', (name, wanted) => {
  expect(fileNameFrom(name)).toBe(wanted);
});

test('a long name is cut between characters', () => {
  const size = (name: string) => new TextEncoder().encode(name).length;
  expect(fileNameFrom('a'.repeat(300))).toBe('a'.repeat(200));
  const families = fileNameFrom('👨‍👩‍👧‍👦'.repeat(30));
  expect(size(families)).toBeLessThanOrEqual(200);
  expect(families.replaceAll('👨‍👩‍👧‍👦', '')).toBe('');
});

test('whatever someone types gives a name that every system accepts, and which stays as it is', async () => {
  await fc.assert(
    fc.property(fc.string({ unit: 'binary', maxLength: 300 }), (typed) => {
      const name = fileNameFrom(typed);
      expect(name).not.toMatch(/[<>:"/\\|?*\p{Cc}]|^[. ]|[. ]$/u);
      expect(`${name}.slfm`).not.toMatch(/^(con|prn|aux|nul|com\d|lpt\d)\./i);
      expect(new TextEncoder().encode(`${name}.slfm`).length).toBeLessThan(255);
      expect(fileNameFrom(name)).toBe(name);
    }),
  );
});
