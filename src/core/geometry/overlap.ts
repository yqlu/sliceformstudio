import { contains, type Polygon, polygonEdges } from './polygon.ts';
import { distanceToSegment } from './segment.ts';
import type { Point, Space } from './space.ts';
import { add, cross, direction, type Line, midpoint, norm, scale, subtract } from './vector.ts';

/** px. Tiles side by side can reach into each other by a rounding error. */
const DEPTH = 1;

/** Whether two polygons cover a common area, and don't just touch. Both list their vertices clockwise on the screen. */
export function overlap<S extends Space>(a: Polygon<S>, b: Polygon<S>): boolean {
  const [edgesOfA, edgesOfB] = [polygonEdges(a), polygonEdges(b)];
  // Most neighbours have a line between them, and that is found quickly.
  const isBetween = (line: Line<S>) => separates(line, a, b);
  if (edgesOfA.some(isBetween) || edgesOfB.some(isBetween)) return false;
  return (
    edgesOfA.some((edge) => isInside(b, edgesOfB, besideEdge(edge))) ||
    edgesOfB.some((edge) => isInside(a, edgesOfA, besideEdge(edge))) ||
    edgesOfA.some((edge) => edgesOfB.some((other) => cutsThrough(edge, other) && cutsThrough(other, edge)))
  );
}

/** px from a line. Positive on the inner side of a polygon that the line is an edge of. */
const heightOver = <S extends Space>(line: Line<S>, point: Point<S>): number =>
  cross(direction(line), subtract(point, line[0])) / norm(direction(line));

function separates<S extends Space>(line: Line<S>, a: Polygon<S>, b: Polygon<S>): boolean {
  const isAbove = (point: Point<S>) => heightOver(line, point) > -DEPTH;
  const isBelow = (point: Point<S>) => heightOver(line, point) < DEPTH;
  return (a.every(isAbove) && b.every(isBelow)) || (a.every(isBelow) && b.every(isAbove));
}

/** A point of the polygon that is safely away from its border. */
function besideEdge<S extends Space>(edge: Line<S>): Point<S> {
  const { x, y } = direction(edge);
  return add(midpoint(edge), scale({ x: -y, y: x }, (2 * DEPTH) / norm({ x, y })));
}

const isInside = <S extends Space>(
  polygon: Polygon<S>,
  edges: readonly Line<S>[],
  point: Point<S>,
): boolean => contains(polygon, point) && edges.every((edge) => distanceToSegment(point, edge) > DEPTH);

/** Whether the ends of a segment are clearly on both sides of a line. */
function cutsThrough<S extends Space>(line: Line<S>, [from, to]: Line<S>): boolean {
  const [a, b] = [heightOver(line, from), heightOver(line, to)];
  return Math.min(Math.abs(a), Math.abs(b)) > DEPTH && a > 0 !== b > 0;
}
