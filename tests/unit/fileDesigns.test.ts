import { describe, expect, test } from 'vitest';
import { recolorStrips } from '../../src/core/trace/recolor.ts';
import { settleColors } from '../../src/core/trace/settleColors.ts';
import { openCorpus, openExact } from '../support/compare.ts';
import { DESIGNS } from '../support/recordings.ts';
import { expectSameAfterSaving, withoutIds } from '../support/savedFile.ts';
import { generatedStrands, traceAll } from '../support/trace.ts';

describe.each(DESIGNS)('%s', (name) => {
  const design = settleColors(openExact(name));
  const opened = expectSameAfterSaving(design);

  test('has the same strips and colors after saving', () => {
    const [before, after] = [design, opened].map((one) => {
      const traced = traceAll(one, generatedStrands(one));
      return withoutIds(one, { traced, colors: recolorStrips(one.colors, traced) });
    });
    expect(after).toEqual(before);
  });

  test('is the same after saving with measured positions', () => {
    const saved = expectSameAfterSaving(settleColors(openCorpus(name).design));
    expect(saved.groups.every(({ kind }) => kind === 'measured')).toBe(true);
  });
});
