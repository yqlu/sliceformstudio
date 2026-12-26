import { defined } from '../brand.ts';
import { ROUNDING } from '../tolerances.ts';
import { type Polygon, polygonArea } from './polygon.ts';
import { distanceToSegment } from './segment.ts';
import type { Point, Space } from './space.ts';
import { cross, subtract } from './vector.ts';

/**
 * Corners of the convex hull. On the screen, the hull is to the left of the way from one corner to the next.
 * Empty if the points are all in one place or on one line.
 */
export function convexHull<S extends Space>(points: readonly Point<S>[]): readonly Point<S>[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  return withoutFlatCorners([...sideOfHull(sorted), ...sideOfHull(sorted.toReversed())], ROUNDING);
}

/** px². Points on one line can span a sliver, because positions in a file are up to 0.0002 px off. */
const SMALLEST_AREA = 1;

/** Whether a polygon has the corners of its own hull and lists them in the same way, from any corner on. */
export function isConvex<S extends Space>(corners: Polygon<S>): boolean {
  const hull = convexHull(corners);
  const [first] = hull;
  if (!first || hull.length !== corners.length || polygonArea(hull) < SMALLEST_AREA) return false;
  const from = corners.indexOf(first);
  return hull.every((corner, i) => corner === corners[(from + i) % corners.length]);
}

/** The convex polygon around some points, which stays as it is if they are one already. null if they span no area. */
export function polygonAround<S extends Space>(points: readonly Point<S>[]): Polygon<S> | null {
  if (isConvex(points)) return points;
  const hull = convexHull(points);
  return polygonArea(hull) < SMALLEST_AREA ? null : hull;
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

/**
 * Without corners that are nearer than `least` to the line between their neighbours. One at a time and the flattest first,
 * because the others are judged by the corners that are left. Empty if fewer than three stay.
 */
export function withoutFlatCorners<S extends Space>(
  hull: readonly Point<S>[],
  least: number,
): readonly Point<S>[] {
  let left = hull;
  while (left.length >= 3) {
    const heights = left.map((corner, i) => {
      const [before, after] = [left.at(i - 1), left[(i + 1) % left.length]];
      return distanceToSegment(corner, [defined(before, 'corner'), defined(after, 'corner')]);
    });
    const flattest = Math.min(...heights);
    if (flattest >= least) return left;
    left = left.toSpliced(heights.indexOf(flattest), 1);
  }
  return [];
}
