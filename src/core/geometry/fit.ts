import { defined } from '../brand.ts';
import { vertexMean } from './polygon.ts';
import { type Affine, apply, type Point, rotation, type Space } from './space.ts';
import { cross, direction, distance, dot, type Line, midpoint, norm, subtract } from './vector.ts';

export interface Fit<A extends Space, B extends Space> {
  readonly place: Affine<A, B>;
  /** How far apart the two points of the worst pair still are. */
  readonly farthest: number;
}

/** Turns and moves points onto others, one to one, so that the sum of the squared distances is the least. */
export function bestFit<A extends Space, B extends Space>(
  from: readonly Point<A>[],
  onto: readonly Point<B>[],
): Fit<A, B> {
  const [center, target] = [vertexMean(from), vertexMean(onto)];
  // Turning by this angle makes the sum of the dot products of all pairs the largest.
  let along = 0;
  let across = 0;
  const pairs = from.map((point, i) => [point, defined(onto[i], 'point')] as const);
  for (const [point, other] of pairs) {
    const [a, b] = [subtract(point, center), subtract(other, target)];
    along += a.x * b.x + a.y * b.y;
    across += a.x * b.y - a.y * b.x;
  }
  const turn = rotation<A, B>(Math.atan2(across, along));
  const { x, y } = subtract(target, apply(turn, center));
  const place = { ...turn, e: x, f: y };
  const farthest = pairs.reduce((most, [a, b]) => Math.max(most, distance(apply(place, a), b)), 0);
  return { place, farthest };
}

/** Turns a line to run against another one, with their middles in the same place. */
export function ontoEdge<A extends Space, B extends Space>(fixed: Line<B>, moving: Line<A>): Affine<A, B> {
  const to = direction(fixed);
  const from = direction(moving);
  const lengths = norm(to) * norm(from);
  // A side can be typed so short that both its ends are rounded to the same place. It has no direction then.
  const cos = lengths === 0 ? -1 : -dot<Space>(from, to) / lengths;
  const sin = lengths === 0 ? 0 : -cross<Space>(from, to) / lengths;
  const target = midpoint(fixed);
  const middle = midpoint(moving);
  return {
    a: cos,
    b: sin,
    c: -sin,
    d: cos,
    e: target.x - (cos * middle.x - sin * middle.y),
    f: target.y - (sin * middle.x + cos * middle.y),
  };
}
