// Tolerances that are only for rounding have to be far from everything that matters, so their exact value never does.
import { afterEach, expect, test, vi } from 'vitest';
import { signedArea } from '../../src/core/geometry/polygon.ts';
import type { Design } from '../../src/core/model/design.ts';
import type { TracedGroup } from '../../src/core/trace/strip.ts';
import { corpusText } from '../support/recordings.ts';

const PATH = '../../src/core/tolerances.ts';
type Tolerances = typeof import('../../src/core/tolerances.ts');

afterEach(() => {
  vi.doUnmock(PATH);
  vi.resetModules();
});

async function openWith(name: string, factor: number) {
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
      BORDER: scaled(original.BORDER),
    };
  });
  const { openDesign } = await import('../../src/core/file/openDesign.ts');
  const { traceDesign } = await import('../../src/core/trace/traceDesign.ts');
  const { outlineStrips } = await import('../../src/core/trace/outline.ts');
  let id = 0;
  const opened = openDesign(corpusText(name), () => `${id++}`);
  if (!opened.ok) throw new Error(name);
  return { design: opened.value, traced: traceDesign(opened.value), outlineStrips };
}

/** What is traced in a design, without the last digits of its lengths. */
async function tracedWith(name: string, factor: number): Promise<string> {
  const { design, traced, outlineStrips } = await openWith(name, factor);
  return summaryOf(design, traced, outlineStrips);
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

/** px² of each strip. */
async function areasWith(name: string, thickness: number, factor: number): Promise<readonly number[]> {
  const { design, traced, outlineStrips } = await openWith(name, factor);
  const wide = { ...design, settings: { ...design.settings, thickness } };
  return traced
    .flatMap((group) => outlineStrips(wide, group))
    .map((outline) => outline.reduce((sum, polygon) => sum + signedArea(polygon), 0));
}

test.each(['gallery/festival', 'gallery/dendrite', 'starter/18filler', 'old/altair_v02'])(
  'wide strips of %s are as large with three times as much tolerance, and with a third',
  async (name) => {
    for (const width of [9, 17, 28]) {
      const now = await areasWith(name, width, 1);
      for (const factor of [3, 1 / 3]) {
        const other = await areasWith(name, width, factor);
        const far = now.map((area, strip) => Math.abs(area - (other[strip] ?? 0)));
        // Strips have thousands of px², and their borders are hundreds of px long.
        expect(Math.max(...far), `${width} px, ${factor} times`).toBeLessThan(5);
      }
    }
  },
);
