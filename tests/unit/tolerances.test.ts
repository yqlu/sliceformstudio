// Tolerances that are only for rounding have to be far from everything that matters, so their exact value never does.
import { afterEach, expect, test, vi } from 'vitest';
import type { Design } from '../../src/core/model/design.ts';
import type { TracedGroup } from '../../src/core/trace/strip.ts';
import { corpusText } from '../support/recordings.ts';

const PATH = '../../src/core/tolerances.ts';
type Tolerances = typeof import('../../src/core/tolerances.ts');

afterEach(() => {
  vi.doUnmock(PATH);
  vi.resetModules();
});

/** What is traced in a design, without the last digits of its lengths. */
async function tracedWith(name: string, factor: number): Promise<string> {
  vi.resetModules();
  vi.doMock(PATH, async (importOriginal) => {
    const original = await importOriginal<Tolerances>();
    const scaled = <T extends object>(all: T) =>
      Object.fromEntries(Object.entries(all).map(([key, value]) => [key, value * factor]));
    return {
      ...original,
      SAME: scaled(original.SAME),
      PRESET: scaled(original.PRESET),
      ROUNDING: original.ROUNDING * factor,
    };
  });
  const { openDesign } = await import('../../src/core/file/openDesign.ts');
  const { traceDesign } = await import('../../src/core/trace/traceDesign.ts');
  const { outlineStrips } = await import('../../src/core/trace/outline.ts');
  let id = 0;
  const opened = openDesign(corpusText(name), () => `${id++}`);
  if (!opened.ok) throw new Error(name);
  return summaryOf(opened.value, traceDesign(opened.value), outlineStrips);
}

const summaryOf = (
  design: Design,
  traced: readonly TracedGroup[],
  outline: (design: Design, group: TracedGroup) => readonly (readonly unknown[])[],
): string =>
  JSON.stringify(
    traced.map((group) => ({
      strips: group.strips.map(({ closed, startsOver, extended, lengths, path }) => ({
        closed,
        startsOver,
        extended,
        steps: path.length,
        lengths: lengths.map((part) => part.map((length) => length.toFixed(1))),
      })),
      pieces: outline(design, group).map((pieces) => pieces.length),
      conflicts: group.conflicts.length,
    })),
  );

test.each([
  'gallery/festival',
  'gallery/medallion',
  'gallery/lucky_7',
  'gallery/cathedral',
  'starter/18filler',
  'old/altair_v02',
  'old/mandala_cropped',
])('%s is the same with three times as much tolerance for rounding, and with a third', async (name) => {
  const now = await tracedWith(name, 1);
  expect(await tracedWith(name, 3)).toBe(now);
  expect(await tracedWith(name, 1 / 3)).toBe(now);
  // Otherwise nothing would have been tried out.
  expect(await tracedWith(name, 3000)).not.toBe(now);
});
