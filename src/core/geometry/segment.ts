import type { Point, Space } from './space.ts';
import { distance, dot, type Line, scale, subtract } from './vector.ts';

export interface Meeting<S extends Space> {
  /** 'touching' is within 1% of an end of either segment. Only cropping cares about those. */
  readonly kind: 'crossing' | 'touching';
  readonly point: Point<S>;
  /** Position along the first segment, 0 at its start and 1 at its end. */
  readonly t: number;
  /** Position along the second segment. */
  readonly u: number;
}

/** null when the segments are parallel or don't reach each other. */
export function intersect<S extends Space>(first: Line<S>, second: Line<S>): Meeting<S> | null {
  const [a1, a2] = first;
  const [b1, b2] = second;
  const det = (b2.y - b1.y) * (a2.x - a1.x) - (b2.x - b1.x) * (a2.y - a1.y);
  if (det === 0) return null;
  const t = ((b2.x - b1.x) * (a1.y - b1.y) - (b2.y - b1.y) * (a1.x - b1.x)) / det;
  const u = ((a2.x - a1.x) * (a1.y - b1.y) - (a2.y - a1.y) * (a1.x - b1.x)) / det;
  const point = { x: a1.x + t * (a2.x - a1.x), y: a1.y + t * (a2.y - a1.y) };
  const inside = (x: number) => 0.01 < x && x < 0.99;
  if (inside(t) && inside(u)) return { kind: 'crossing', point, t, u };
  const nearEnd = (x: number) => (-0.01 < x && x < 0.01) || (0.99 < x && x < 1.01);
  const reaches = (x: number) => -0.01 < x && x < 1.01;
  if ((nearEnd(t) && reaches(u)) || (nearEnd(u) && reaches(t))) return { kind: 'touching', point, t, u };
  return null;
}

export function distanceToSegment<S extends Space>(point: Point<S>, [from, to]: Line<S>): number {
  const along = subtract(to, from);
  const t = dot(subtract(point, from), along) / dot(along, along);
  if (!(t > 0)) return distance(point, from);
  return t < 1 ? distance(subtract(point, from), scale(along, t)) : distance(point, to);
}
