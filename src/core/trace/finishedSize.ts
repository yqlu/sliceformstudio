import { convexHull } from '../crop/hull.ts';
import { type Polygon, polygonEdges } from '../geometry/polygon.ts';
import type { Point } from '../geometry/space.ts';
import { cross, direction, distance, dot } from '../geometry/vector.ts';
import type { Design } from '../model/design.ts';
import { piecesOf } from './outline.ts';
import type { TracedGroup } from './strip.ts';

/** px of the design. */
export interface FinishedSize {
  /** The longer side. */
  readonly length: number;
  readonly width: number;
}

/**
 * How large the finished piece is. Paper stands on its edge along the middle of each strip, so the width that strips are
 * drawn with doesn't count. null if there are no strips.
 */
export const finishedSize = (design: Design, traced: readonly TracedGroup[]): FinishedSize | null =>
  largestBox(
    traced.map((group) =>
      piecesOf(design, group)
        .strips.flat()
        .flatMap(({ line }) => line),
    ),
  );

/**
 * The smallest box around the points of a group, whichever way it is turned. With several groups, it is the largest of
 * these. null if there are no points.
 */
export function largestBox(groups: readonly (readonly Point<'group'>[])[]): FinishedSize | null {
  const area = ({ length, width }: FinishedSize) => length * width;
  return groups
    .flatMap((points) => smallestBox(points) ?? [])
    .reduce<FinishedSize | null>(
      (largest, box) => (largest && area(largest) >= area(box) ? largest : box),
      null,
    );
}

function smallestBox(points: readonly Point<'group'>[]): FinishedSize | null {
  const hull = convexHull(points);
  return hull.length > 0 ? boxAround(hull) : boxAlong(points);
}

/** One side of the smallest box lies along a side of the hull, so no other directions have to be tried. */
function boxAround(hull: Polygon<'group'>): FinishedSize | null {
  let smallest: FinishedSize | null = null;
  for (const side of polygonEdges(hull)) {
    const along = direction(side);
    const scale = Math.hypot(along.x, along.y);
    const sides = [
      range(hull.map((corner) => dot(along, corner))) / scale,
      range(hull.map((corner) => cross(along, corner))) / scale,
    ];
    const [length, width] = [Math.max(...sides), Math.min(...sides)];
    if (!smallest || length * width < smallest.length * smallest.width) smallest = { length, width };
  }
  return smallest;
}

/** For points on one line, such as those of a single straight strip. */
function boxAlong(points: readonly Point<'group'>[]): FinishedSize | null {
  const [first] = points;
  if (!first) return null;
  const farthestFrom = (from: Point<'group'>) =>
    points.reduce((farthest, point) => (distance(from, point) > distance(from, farthest) ? point : farthest));
  const end = farthestFrom(first);
  return { length: distance(end, farthestFrom(end)), width: 0 };
}

const range = (values: readonly number[]): number => Math.max(...values) - Math.min(...values);
