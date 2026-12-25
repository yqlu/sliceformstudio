import { expect } from 'vitest';
import { defined } from '../../src/core/brand.ts';
import type { Design } from '../../src/core/model/design.ts';
import { piecesOf } from '../../src/core/trace/outline.ts';
import { halfWidthFor, pieceOutliner } from '../../src/core/trace/pieceOutline.ts';
import type { StripOutline, TracedGroup } from '../../src/core/trace/strip.ts';
import { type RecordedOutlines, recordedOutlines, type XY } from './recordings.ts';
import { outlineDistance } from './trace.ts';

const inFirstGroup = (...strips: readonly number[]): readonly XY[] => strips.map((strip) => [0, strip]);

/** Strips that are drawn differently from the recording on purpose, as [group, strip]. */
export const REDRAWN: Readonly<Record<string, readonly XY[]>> = {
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
  // Where these strips cross another one twice in a row, the recording has a hole.
  'starter/18filler': inFirstGroup(
    ...[1, 2, 4, 6, 8, 10, 16, 18, 19, 21, 22, 27, 29, 30, 35, 37, 38, 43, 45, 46, 51, 53, 54, 59],
  ),
  'starter/pentagonrhomb': inFirstGroup(
    ...[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 21, 26, 31, 36],
  ),
};

/**
 * The legacy app draws a piece like an earlier one if they are the same to 0.1 px. In these recordings, some
 * outlines are off because of that.
 */
const DRAWN_LIKE_ANOTHER: readonly string[] = [
  'starter/57',
  'gallery/constellation_i_colored',
  'gallery/medallion',
  'gallery/strata',
  'gallery/strata_colored',
  'gallery/undergrowth',
  'gallery/undergrowth_colored',
  'old/altair_v02',
  'old/cylinder_v02',
  'old/fireworks_175_tiles',
  'old/mandala_cropped',
  'old/strata_two_groups',
];

/** px. Recordings have 3 decimals. */
const ROUNDING = 0.002;

/**
 * Each piece of a strip in its full width, without what passes over its ends. The legacy app draws strips like that, also where
 * others have met them.
 */
export function outlinesOneByOne(design: Design, traced: TracedGroup): readonly StripOutline[] {
  const draw = pieceOutliner(halfWidthFor(design.settings.thickness));
  return piecesOf(design, traced).strips.map((pieces) => pieces.flatMap(draw));
}

/** Compares a design with its recording. Fails if one that is listed above as different isn't. */
export function expectRecordedOutlines(name: string, actual: readonly (readonly StripOutline[])[]): void {
  const recorded = recordedOutlines(name);
  const redrawn = REDRAWN[name] ?? [];
  const isOff = DRAWN_LIKE_ANOTHER.includes(name);
  expectOutlines(actual, recorded, isOff ? 0.1 : ROUNDING, redrawn);
  if (isOff) expect(differentStrips(actual, recorded, ROUNDING).length).toBeGreaterThan(redrawn.length);
}

/** `redrawn` lists the strips that are further than the tolerance from the recording. */
export function expectOutlines(
  actual: readonly (readonly StripOutline[])[],
  recorded: RecordedOutlines,
  tolerance: number,
  redrawn: readonly XY[] = [],
): void {
  expect(actual.map((strips) => strips.length)).toEqual(recorded.map((strips) => strips.length));
  const different = differentStrips(actual, recorded, tolerance);
  expect(
    different.map(({ at }) => at),
    `px apart: ${different.map(({ distance }) => distance.toFixed(3)).join(', ')}`,
  ).toEqual(redrawn);
}

const differentStrips = (
  actual: readonly (readonly StripOutline[])[],
  recorded: RecordedOutlines,
  tolerance: number,
): readonly { readonly at: XY; readonly distance: number }[] =>
  recorded.flatMap((strips, g) =>
    strips.flatMap((polygons, s) => {
      const distance = outlineDistance(defined(actual[g]?.[s], 'outline'), polygons);
      return distance < tolerance ? [] : [{ at: [g, s] as const, distance }];
    }),
  );
