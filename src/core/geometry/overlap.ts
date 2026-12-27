import { SIDE_BY_SIDE } from '../tolerances.ts';
import { contains, type Polygon, polygonEdges } from './polygon.ts';
import type { Point, Space } from './space.ts';
import { add, cross, direction, dot, type Line, norm, scale, subtract } from './vector.ts';

/**
 * Whether two polygons cover a common area, and don't just touch: a point of one of them is more than `depth` px inside the other.
 * Both list their vertices clockwise on the screen.
 */
export function overlap<S extends Space>(
  a: Polygon<S>,
  b: Polygon<S>,
  depth: number = SIDE_BY_SIDE,
): boolean {
  const [edgesOfA, edgesOfB] = [polygonEdges(a), polygonEdges(b)];
  // Most neighbours have a line between them, and that is found quickly.
  if (
    edgesOfA.some((edge) => separates(edge, a, b, depth)) ||
    edgesOfB.some((edge) => separates(edge, b, a, depth))
  )
    return false;
  return (
    edgesOfA.some((edge) => pointInside(edge, b, edgesOfB, depth) !== null) ||
    edgesOfB.some((edge) => pointInside(edge, a, edgesOfA, depth) !== null) ||
    // No border runs through the inside of the other one, so that is covered as a whole or not at all.
    edgesOfB.some((edge) => {
      const inner = pointInside(movedInwards(edge, 1.01 * depth), b, edgesOfB, depth);
      return inner !== null && contains(a, inner);
    })
  );
}

/**
 * Whether the line of an edge has its own polygon on the inner side and the other one on the outer side. Each may reach half the
 * depth over it, because what they share then lies in a stripe that is too narrow.
 */
function separates<S extends Space>(
  edge: Line<S>,
  own: Polygon<S>,
  other: Polygon<S>,
  depth: number,
): boolean {
  const along = direction(edge);
  const slack = (norm(along) * depth) / 2;
  const side = (point: Point<S>) => cross(along, subtract(point, edge[0]));
  return other.every((point) => side(point) <= slack) && own.every((point) => side(point) >= -slack);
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
  depth: number,
): Point<S> | null {
  const nearBorder = edges
    .flatMap((edge) => [nearCorner(line, edge[0], depth), nearEdge(line, edge, depth)])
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
function nearCorner<S extends Space>(line: Line<S>, corner: Point<S>, reach: number): Stretch | null {
  const along = direction(line);
  const toStart = subtract(line[0], corner);
  const length2 = dot(along, along);
  const middle = -dot(toStart, along) / length2;
  const half2 = middle * middle - (dot(toStart, toStart) - reach * reach) / length2;
  return half2 > 0 ? onLine(middle - Math.sqrt(half2), middle + Math.sqrt(half2)) : null;
}

/** The stretch of a line that is beside an edge and near it. */
function nearEdge<S extends Space>(line: Line<S>, edge: Line<S>, reach: number): Stretch | null {
  const [along, side] = [direction(line), direction(edge)];
  const start = subtract(line[0], edge[0]);
  const length = norm(side);
  const beside = whenBetween(dot(start, side), dot(along, side), 0, length * length);
  const near = whenBetween(cross(side, start), cross(side, along), -reach * length, reach * length);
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
