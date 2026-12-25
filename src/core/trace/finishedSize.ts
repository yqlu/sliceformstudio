import { convexHull } from '../crop/hull.ts';
import { type Polygon, polygonEdges } from '../geometry/polygon.ts';
import { cross, direction, dot } from '../geometry/vector.ts';
import type { StripOutline } from './strip.ts';

/** px of the design. */
export interface FinishedSize {
  /** The longer side. */
  readonly length: number;
  readonly width: number;
}

/**
 * How large the finished piece is: the smallest box around the strips of a group, whichever way it is turned. With several
 * groups, it is the largest of these. null if there are no strips.
 */
export function finishedSize(groups: readonly (readonly StripOutline[])[]): FinishedSize | null {
  const area = ({ length, width }: FinishedSize) => length * width;
  return groups
    .flatMap((outlines) => smallestBox(convexHull(outlines.flat(2))) ?? [])
    .reduce<FinishedSize | null>(
      (largest, box) => (largest && area(largest) >= area(box) ? largest : box),
      null,
    );
}

/** One side of the smallest box lies along a side of the hull, so no other directions have to be tried. */
function smallestBox(hull: Polygon<'group'>): FinishedSize | null {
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

const range = (values: readonly number[]): number => Math.max(...values) - Math.min(...values);
