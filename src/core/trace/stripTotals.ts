import type { Point } from '../geometry/space.ts';
import type { Strip, StripLengths, StripOutline } from './strip.ts';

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
const ONE_PLACE = 0.01;

/** Over all strips of a design, whichever color they have. */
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

/**
 * How wide the finished piece is, in px of the design: the larger side of the box around a group's outlines.
 * With several groups it is the widest one. Groups are measured along their own axes, so turning one changes
 * nothing. The legacy app can show a little more, because it includes the browser's boxes around turned tiles.
 */
export function totalWidth(groups: readonly (readonly StripOutline[])[]): number {
  return Math.max(0, ...groups.map((outlines) => largerSide(outlines.flat(2))));
}

function largerSide(points: readonly Point<'group'>[]): number {
  const range = (values: readonly number[]) => {
    let [low, high] = [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
    for (const value of values) {
      low = Math.min(low, value);
      high = Math.max(high, value);
    }
    return high - low;
  };
  if (points.length === 0) return 0;
  return Math.max(range(points.map((p) => p.x)), range(points.map((p) => p.y)));
}
