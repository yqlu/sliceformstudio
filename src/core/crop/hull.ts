import { defined } from '../brand.ts';
import type { Point, Space } from '../geometry/space.ts';
import { cross, dot, subtract } from '../geometry/vector.ts';

/**
 * Corners of the convex hull, starting at the smallest x (then y) and going along the side with larger y first.
 * The order decides which side of the hull cuts a strand that meets a corner.
 *
 * There is no tolerance: a point in the middle of a side is left out only if it is exactly on the line. Crop
 * points often lie on one line up to rounding, so a hull can have corners of almost 180 degrees. Fewer than 3
 * corners come back when the points are all in one place or exactly on one line.
 */
export function convexHull<S extends Space>(points: readonly Point<S>[]): readonly Point<S>[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const hull: Point<S>[] = [];
  // There along one side and back along the other. Both passes visit the last point, which is dropped the
  // second time, and the first point is visited again at the very end.
  for (const point of [...sorted, ...sorted.toReversed()]) {
    while (hull.length >= 2 && isRedundant(fromEnd(hull, 2), fromEnd(hull, 1), point)) hull.pop();
    hull.push(point);
  }
  hull.pop();
  return hull;
}

const fromEnd = <T>(items: readonly T[], back: number): T => defined(items.at(-back), 'hull corner');

/** Whether the path a, b, c turns the wrong way at b, or b lies on the line between the other two. */
function isRedundant<S extends Space>(a: Point<S>, b: Point<S>, c: Point<S>): boolean {
  const toA = subtract(a, b);
  const toC = subtract(c, b);
  const turn = cross(toA, toC);
  return turn < 0 || (turn === 0 && dot(toA, toC) <= 0);
}
