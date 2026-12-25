import { expect } from 'vitest';
import { defined } from '../../src/core/brand.ts';
import type { StripOutline } from '../../src/core/trace/strip.ts';
import { type RecordedOutlines, recordedOutlines, type XY } from './recordings.ts';
import { outlineDistance } from './trace.ts';

/** Strips that are drawn differently from the recording on purpose, as [group, strip]. */
const REDRAWN: Readonly<Record<string, readonly XY[]>> = {
  // In the recording, these loops have the point at their seam twice, which draws spikes of up to 2.6 px.
  'gallery/estuary': [
    [0, 6],
    [0, 7],
  ],
  'gallery/estuary_colored': [
    [0, 6],
    [0, 7],
  ],
  // Strip 4 is a loop, and in the recording the wrong section is at its seam. It is drawn with a jump there and
  // goes under twice in a row, where it crosses strip 0.
  'old/fireworks_175_tiles': [
    [0, 0],
    [0, 4],
  ],
};

/**
 * Compares a design with its recording, up to a distance in px. Strips that are redrawn on purpose have to
 * differ by more than that.
 */
export function expectRecordedOutlines(
  name: string,
  actual: readonly (readonly StripOutline[])[],
  tolerance: number,
): void {
  expectOutlines(actual, recordedOutlines(name), tolerance, REDRAWN[name]);
}

export function expectOutlines(
  actual: readonly (readonly StripOutline[])[],
  recorded: RecordedOutlines,
  tolerance: number,
  redrawn: readonly XY[] = [],
): void {
  expect(actual.map((strips) => strips.length)).toEqual(recorded.map((strips) => strips.length));
  const different = recorded.flatMap((strips, g) =>
    strips.flatMap((polygons, s) => {
      const distance = outlineDistance(defined(actual[g]?.[s], 'outline'), polygons);
      return distance < tolerance ? [] : [{ at: [g, s], distance }];
    }),
  );
  expect(
    different.map(({ at }) => at),
    `px apart: ${different.map(({ distance }) => distance.toFixed(3)).join(', ')}`,
  ).toEqual(redrawn);
}
