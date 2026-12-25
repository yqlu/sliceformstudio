import { defined } from '../brand.ts';
import { distanceToSegment } from '../geometry/segment.ts';
import type { Point, Space } from '../geometry/space.ts';
import { cross, subtract } from '../geometry/vector.ts';

/** px. Vertices are rounded to 6 decimals, so points on one line can be nearly this far from it. */
const FLAT = 1e-5;

/**
 * Corners of the convex hull. On the screen, the hull is to the left of the way from one corner to the next.
 * Empty if the points are all in one place or on one line.
 */
export function convexHull<S extends Space>(points: readonly Point<S>[]): readonly Point<S>[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  return withoutFlatCorners([...sideOfHull(sorted), ...sideOfHull(sorted.toReversed())]);
}

/**
 * The corners from the first point to the last, going round one side. Without the last point, which begins the
 * other side. Each side is worked out by itself, because where they meet in a line, rounding could take away
 * the corner at its end.
 */
function sideOfHull<S extends Space>(sorted: readonly Point<S>[]): readonly Point<S>[] {
  const corners: Point<S>[] = [];
  for (const point of sorted) {
    while (corners.length >= 2 && !isCorner(fromEnd(corners, 2), fromEnd(corners, 1), point)) corners.pop();
    corners.push(point);
  }
  return corners.slice(0, -1);
}

const fromEnd = <T>(items: readonly T[], back: number): T => defined(items.at(-back), 'hull corner');

/** Whether the way from a to c goes round b on the outside. */
const isCorner = <S extends Space>(a: Point<S>, b: Point<S>, c: Point<S>): boolean =>
  cross(subtract(a, b), subtract(c, b)) > 0;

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
