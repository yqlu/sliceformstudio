import type { Strip, StripLengths } from './strip.ts';

/** px in the design. Multiply by the width factor for px on the sheet. */
export interface StripTotals {
  /** Includes extensions and tabs. 0 if there are no strips. */
  readonly longestStrip: number;
  /** The shortest distance between two slits, creases or ends that aren't at one place. Infinity if there are no strips. */
  readonly shortestSegment: number;
}

export const totalLength = (strip: StripLengths): number =>
  strip.flat().reduce((sum, length) => sum + length, 0);

/**
 * px. A slit can be right on a crease. In tiles that were typed with rounded numbers, it can also be some 0.001 px away.
 */
export const ONE_PLACE = 0.01;

export function stripTotals(strips: readonly Pick<Strip, 'lengths'>[]): StripTotals {
  let longestStrip = 0;
  let shortestSegment = Number.POSITIVE_INFINITY;
  for (const { lengths } of strips) {
    longestStrip = Math.max(longestStrip, totalLength(lengths));
    for (const length of lengths.flat()) {
      if (length > ONE_PLACE) shortestSegment = Math.min(shortestSegment, length);
    }
  }
  return { longestStrip, shortestSegment };
}
