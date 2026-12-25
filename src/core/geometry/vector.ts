import { SAME } from '../tolerances.ts';
import { near } from './numeric.ts';
import type { Point, Space } from './space.ts';

export type Line<S extends Space> = readonly [Point<S>, Point<S>];

export const add = <S extends Space>(a: Point<S>, b: Point<S>): Point<S> => ({ x: a.x + b.x, y: a.y + b.y });
export const subtract = <S extends Space>(a: Point<S>, b: Point<S>): Point<S> => ({
  x: a.x - b.x,
  y: a.y - b.y,
});
export const scale = <S extends Space>(p: Point<S>, k: number): Point<S> => ({ x: p.x * k, y: p.y * k });
export const dot = <S extends Space>(a: Point<S>, b: Point<S>): number => a.x * b.x + a.y * b.y;
export const cross = <S extends Space>(a: Point<S>, b: Point<S>): number => a.x * b.y - a.y * b.x;
export const norm = <S extends Space>(p: Point<S>): number => Math.sqrt(p.x * p.x + p.y * p.y);
export const distance = <S extends Space>(a: Point<S>, b: Point<S>): number => norm(subtract(a, b));
export const direction = <S extends Space>(line: Line<S>): Point<S> => subtract(line[1], line[0]);

/** px tolerance on each axis separately, not on the distance. */
export const samePlace = <S extends Space>(
  a: Point<S>,
  b: Point<S>,
  tolerance: number = SAME.place,
): boolean => near(a.x, b.x, tolerance) && near(a.y, b.y, tolerance);

/** proportion 1 is the FIRST end of the line and 0 is the second. */
export const alongEdge = <S extends Space>(line: Line<S>, proportion: number): Point<S> => ({
  x: line[0].x * proportion + line[1].x * (1 - proportion),
  y: line[0].y * proportion + line[1].y * (1 - proportion),
});

export const midpoint = <S extends Space>(line: Line<S>): Point<S> => alongEdge(line, 0.5);

/**
 * Radians, 0 to π. The cosine is rounded to 3 decimals first. Strands on either side of an edge are matched
 * by comparing these angles, and saved files contain them, so the rounding has to stay.
 */
export function angleBetween<S extends Space>(a: Point<S>, b: Point<S>): number {
  const cosine = dot(a, b) / norm(a) / norm(b);
  return Math.acos(Number(cosine.toFixed(3)));
}
