import { defined } from '../brand.ts';
import { distanceToSegment } from '../geometry/segment.ts';
import type { Point, Space } from '../geometry/space.ts';
import { cross, dot, subtract } from '../geometry/vector.ts';

/** px. Vertices are rounded to 6 decimals, so points on one line can be nearly this far from it. */
const FLAT = 1e-5;

/**
 * Corners of the convex hull. On the screen, the hull is to the left of the way from one corner to the next.
 * Empty if the points are all in one place or on one line.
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
  return withoutFlatCorners(hull);
}

const fromEnd = <T>(items: readonly T[], back: number): T => defined(items.at(-back), 'hull corner');

/** Whether the path a, b, c turns the wrong way at b, or b lies on the line between the other two. */
function isRedundant<S extends Space>(a: Point<S>, b: Point<S>, c: Point<S>): boolean {
  const toA = subtract(a, b);
  const toC = subtract(c, b);
  const turn = cross(toA, toC);
  return turn < 0 || (turn === 0 && dot(toA, toC) <= 0);
}

/** One at a time and the flattest first, because its neighbours are judged by the corners that are left. */
function withoutFlatCorners<S extends Space>(hull: readonly Point<S>[]): readonly Point<S>[] {
  let left = hull;
  while (left.length >= 3) {
    const heights = left.map((corner, i) => {
      const [before, after] = [left.at(i - 1), left[(i + 1) % left.length]];
      return distanceToSegment(corner, [defined(before, 'corner'), defined(after, 'corner')]);
    });
    const least = Math.min(...heights);
    if (least >= FLAT) return left;
    left = left.toSpliced(heights.indexOf(least), 1);
  }
  return [];
}
