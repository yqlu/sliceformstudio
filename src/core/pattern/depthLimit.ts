import { near, toRadians } from '../geometry/numeric.ts';
import type { Point } from '../geometry/space.ts';
import { dot } from '../geometry/vector.ts';
import { polar } from './aroundPolygon.ts';

/**
 * Limits by number of sides that come out one lower. The legacy app worked them out from sines. Where the
 * exact limit is a whole number, the last bit of the browser's arithmetic decided whether it drew that depth.
 * Saved designs have to keep their looks, so these are the ones that Chromium 161 missed at the angles that a
 * slider can have, according to tests/recordings/scenarios/motifs-depth-limits.json. There is no rule in them.
 * Tiles with more than 24 sides get the exact limit.
 */
const DRAWN_LOWER: Readonly<
  Record<'rosette' | 'extendedRosette', Readonly<Record<number, readonly number[]>>>
> = {
  rosette: {
    5: [2, 3],
    8: [3],
    9: [5],
    10: [6],
    12: [6, 7],
    14: [8],
    15: [5, 7, 8],
    18: [10],
    20: [9, 11],
    22: [6],
    24: [11, 13],
  },
  extendedRosette: {
    4: [0, 3],
    5: [4],
    9: [5],
    10: [7],
    12: [6, 8],
    14: [9],
    15: [7, 8, 9],
    16: [6, 7, 8],
    18: [7, 9, 10, 11],
    20: [11, 12],
    22: [13],
    24: [10, 11, 12, 14],
  },
};

/**
 * The depth up to which a strand still meets its mirror image. That takes a heading of depth * 180 / sides
 * after the first corner. Negative if there is none.
 *
 * `heading` is in degrees. If `corner`, the second one, lies behind the start of the strand as seen in that
 * direction, the opposite one counts.
 */
export function depthLimit(
  motif: 'rosette' | 'extendedRosette',
  sides: number,
  heading: number,
  corner: Point<'edge'>,
): number {
  const isBehind = dot(corner, polar(1, toRadians(heading))) < 0;
  const steps = ((isBehind ? heading - 180 : heading) * sides) / 180;
  // A whole turn has 2 * sides steps. Those from -sides to 0 point out of the tile.
  const limit = steps - 2 * sides * Math.ceil((steps - sides) / (2 * sides));
  const whole = Math.round(limit);
  if (!near(limit, whole, 1e-9)) return Math.floor(limit);
  return DRAWN_LOWER[motif][sides]?.includes(whole) ? whole - 1 : whole;
}
