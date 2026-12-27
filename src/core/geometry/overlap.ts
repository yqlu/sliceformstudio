import { APART } from '../tolerances.ts';
import { contains, type Polygon, polygonEdges } from './polygon.ts';
import type { Point, Space } from './space.ts';
import { add, cross, direction, dot, type Line, norm, scale, subtract } from './vector.ts';

/**
 * px. A point of one tile that is deeper than this in another one is more than a rounding error. What two exact tiles share is
 * either less than 0.0002 px wide or more than 0.5 px. An area says less, because a long sliver has a large one.
 */
const DEPTH = APART;

/**
 * Whether two polygons cover a common area, and don't just touch: a point of one of them is more than a pixel inside the other.
 * With a wider `stripe`, they may share one as wide as that along an edge that is between them. Both list their vertices
 * clockwise on the screen.
 */
export function overlap<S extends Space>(a: Polygon<S>, b: Polygon<S>, stripe: number = APART): boolean {
  const [edgesOfA, edgesOfB] = [edgesOf(a), edgesOf(b)];
  // Most neighbours have a line between them, and that is found quickly.
  if (
    edgesOfA.some((edge) => separates(edge, a, b, stripe)) ||
    edgesOfB.some((edge) => separates(edge, b, a, stripe))
  )
    return false;
  return (
    edgesOfA.some((edge) => pointInside(edge, b, edgesOfB) !== null) ||
    edgesOfB.some((edge) => pointInside(edge, a, edgesOfA) !== null) ||
    // No border runs through the inside of the other one, so that is covered as a whole or not at all.
    innerPoints(b, edgesOfB).some((point) => contains(a, point)) ||
    innerPoints(a, edgesOfA).some((point) => contains(b, point))
  );
}

/** Whether no point of a polygon is more than a pixel away from its border. */
export const isSliver = (polygon: Polygon<Space>): boolean =>
  innerPoints(polygon, edgesOf(polygon)).length === 0;

/** A side can be typed so short that its ends are rounded to the same place. It has no direction, and says nothing. */
const edgesOf = <S extends Space>(polygon: Polygon<S>): readonly Line<S>[] =>
  polygonEdges(polygon).filter((edge) => norm(direction(edge)) > 0);

/** At least one in each part of a polygon that is more than a pixel away from the border. */
const innerPoints = <S extends Space>(polygon: Polygon<S>, edges: readonly Line<S>[]): readonly Point<S>[] =>
  // Just as far inside as the depth, a line would be on the limit itself.
  edges.flatMap((edge) => pointInside(movedInwards(edge, 1.01 * DEPTH), polygon, edges) ?? []);

/** Whether the line of an edge has its own polygon on one side and the other one on the other, but for a stripe along it. */
function separates<S extends Space>(
  edge: Line<S>,
  own: Polygon<S>,
  other: Polygon<S>,
  stripe: number,
): boolean {
  const along = direction(edge);
  const width = stripe * norm(along);
  const side = (point: Point<S>) => cross(along, subtract(point, edge[0]));
  // The edge itself is at 0. Most of the time, a corner of the other one says no right away.
  if (other.some((point) => side(point) > width)) return false;
  return Math.max(...other.map(side)) - Math.min(...own.map(side)) <= width;
}

function movedInwards<S extends Space>(edge: Line<S>, by: number): Line<S> {
  const { x, y } = direction(edge);
  const inwards = scale<S>({ x: -y, y: x }, by / norm({ x, y }));
  return [add(edge[0], inwards), add(edge[1], inwards)];
}

/** A part of a line, from 0 at its start to 1 at its end. */
type Stretch = readonly [from: number, to: number];

/** A point of a line that is in a polygon and too far from its border to only touch it. null if there is none. */
function pointInside<S extends Space>(
  line: Line<S>,
  polygon: Polygon<S>,
  edges: readonly Line<S>[],
): Point<S> | null {
  const nearBorder = edges
    .flatMap((edge) => [nearCorner(line, edge[0]), nearEdge(line, edge)])
    .filter((stretch) => stretch !== null)
    .sort((one, other) => one[0] - other[0]);
  // What is left between those is inside as a whole or outside as a whole.
  let from = 0;
  for (const [start, end] of [...nearBorder, [1, 1] as const]) {
    if (start > from) {
      const middle = add(line[0], scale(direction(line), (from + start) / 2));
      if (contains(polygon, middle)) return middle;
    }
    from = Math.max(from, end);
  }
  return null;
}

/** The stretch of a line that is near a corner. */
function nearCorner<S extends Space>(line: Line<S>, corner: Point<S>): Stretch | null {
  const along = direction(line);
  const toStart = subtract(line[0], corner);
  const length2 = dot(along, along);
  const middle = -dot(toStart, along) / length2;
  const half2 = middle * middle - (dot(toStart, toStart) - DEPTH * DEPTH) / length2;
  return half2 > 0 ? onLine(middle - Math.sqrt(half2), middle + Math.sqrt(half2)) : null;
}

/** The stretch of a line that is beside an edge and near it. */
function nearEdge<S extends Space>(line: Line<S>, edge: Line<S>): Stretch | null {
  const [along, side] = [direction(line), direction(edge)];
  const start = subtract(line[0], edge[0]);
  const length = norm(side);
  const beside = whenBetween(dot(start, side), dot(along, side), 0, length * length);
  const near = whenBetween(cross(side, start), cross(side, along), -DEPTH * length, DEPTH * length);
  return beside && near && onLine(Math.max(beside[0], near[0]), Math.min(beside[1], near[1]));
}

/** For which t `at + t * step` is between two numbers. */
function whenBetween(at: number, step: number, low: number, high: number): Stretch | null {
  if (step === 0) return at >= low && at <= high ? [-Infinity, Infinity] : null;
  const [one, other] = [(low - at) / step, (high - at) / step];
  return one < other ? [one, other] : [other, one];
}

/** null if nothing of it is on the line. */
const onLine = (from: number, to: number): Stretch | null =>
  from < to && to > 0 && from < 1 ? [from, to] : null;
