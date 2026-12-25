import { describe, expect, test } from 'vitest';
import { compactText } from '../../../src/core/file/compactText.ts';
import { identity } from '../../../src/core/geometry/space.ts';
import { type Design, EMPTY_DESIGN } from '../../../src/core/model/design.ts';
import { settleColors } from '../../../src/core/trace/settleColors.ts';
import { writeDesign } from '../../../src/editor/files/writeDesign.ts';
import { openCorpus, openExact } from '../../support/compare.ts';
import { largeStrata } from '../../support/largeDesign.ts';
import { DESIGNS } from '../../support/recordings.ts';
import { openSaved, withoutIds } from '../../support/savedFile.ts';

describe.each(DESIGNS)('%s', (name) => {
  test.each([
    ['exact', () => openExact(name)],
    ['measured', () => openCorpus(name).design],
  ])('can be saved, and its copy in the browser gives the same design (%s)', (_, open) => {
    const design = settleColors(open());
    const { text, isSound } = writeDesign(design, identity());
    expect(isSound).toBe(true);
    expect(withoutIds(openSaved(text))).toStrictEqual(withoutIds(design));
    expect(withoutIds(openSaved(compactText(design)))).toStrictEqual(withoutIds(design));
  });
});

test('a design without anything in it can be saved', () => {
  expect(writeDesign(EMPTY_DESIGN, identity()).isSound).toBe(true);
});

test('checking a design with 1,160 tiles takes no time that anyone notices', () => {
  const design = largeStrata();
  writeDesign(design, identity());
  const start = performance.now();
  expect(writeDesign(design, identity()).isSound).toBe(true);
  expect(performance.now() - start).toBeLessThan(500);
});

describe('a design that wouldn’t come back as it is', () => {
  const design = openExact('starter/hexagons');
  const [group] = design.groups;
  if (!group) throw new Error('There are no hexagons');
  test.each<[string, Design]>([
    ['refers to a tile that isn’t there', { ...design, palette: [] }],
    [
      'has a number that no file can have',
      { ...design, settings: { ...design.settings, extension: Number.NaN } },
    ],
    ['has a setting that no slider has', { ...design, settings: { ...design.settings, thickness: 1e6 } }],
  ])('%s', (_, broken) => {
    const { text, isSound } = writeDesign(broken, identity());
    expect(isSound).toBe(false);
    // Still something to look into.
    expect(text).toContain('"version"');
    expect(text.length).toBeGreaterThan(100);
  });
});
