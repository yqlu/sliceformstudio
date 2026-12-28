import { APART, TOUCHING } from '../tolerances.ts';
import { type Affine, apply, type Point, type Space } from './space.ts';
import { add, distance, dot, type Line, samePlace, scale, subtract } from './vector.ts';

export interface Meeting<S extends Space> {
  /** 'touching' is close to an end of either segment, on it or just past it. Strands don't cross there. */
  readonly kind: 'crossing' | 'touching';
  readonly point: Point<S>;
  /** Position along the first segment, 0 at its start and 1 at its end. */
  readonly t: number;
  /** Position along the second segment. */
  readonly u: number;
}

const inside = (x: number): boolean => TOUCHING < x && x < 1 - TOUCHING;
const reaches = (x: number): boolean => -TOUCHING < x && x < 1 + TOUCHING;

/** null when the segments are parallel or don't reach each other. */
export function intersect<S extends Space>(first: Line<S>, second: Line<S>): Meeting<S> | null {
  const [a1, a2] = first;
  const [b1, b2] = second;
  const det = (b2.y - b1.y) * (a2.x - a1.x) - (b2.x - b1.x) * (a2.y - a1.y);
  if (det === 0) return null;
  const t = ((b2.x - b1.x) * (a1.y - b1.y) - (b2.y - b1.y) * (a1.x - b1.x)) / det;
  // Most segments don't meet. Leaving early makes drawing a motif with many corners twice as fast.
  if (!reaches(t)) return null;
  const u = ((a2.x - a1.x) * (a1.y - b1.y) - (a2.y - a1.y) * (a1.x - b1.x)) / det;
  if (!reaches(u)) return null;
  const point = { x: a1.x + t * (a2.x - a1.x), y: a1.y + t * (a2.y - a1.y) };
  return { kind: inside(t) && inside(u) ? 'crossing' : 'touching', point, t, u };
}

export function distanceToSegment<S extends Space>(point: Point<S>, [from, to]: Line<S>): number {
  const along = subtract(to, from);
  const t = dot(subtract(point, from), along) / dot(along, along);
  if (!(t > 0)) return distance(point, from);
  return t < 1 ? distance(subtract(point, from), scale(along, t)) : distance(point, to);
}

/** The point of a segment that is the nearest to another point. */
export function nearestOn<S extends Space>(point: Point<S>, [from, to]: Line<S>): Point<S> {
  const along = subtract(to, from);
  const t = Math.min(1, Math.max(0, dot(subtract(point, from), along) / dot(along, along)));
  return add(from, scale(along, t));
}

export const placeLine = <A extends Space, B extends Space>(
  place: Affine<A, B>,
  [from, to]: Line<NoInfer<A>>,
): Line<B> => [apply(place, from), apply(place, to)];

/**
 * Whether two edges are in the same place, within a pixel along both axes, with their tiles on opposite sides. Measured along the
 * edge and across it, `old/irregular_v02` would get other joins.
 */
export const lieOnEachOther = <S extends Space>(a: Line<S>, b: Line<S>): boolean =>
  samePlace(a[0], b[1], APART) && samePlace(a[1], b[0], APART);
