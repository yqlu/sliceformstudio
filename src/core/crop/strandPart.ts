import { defined } from '../brand.ts';
import { round6 } from '../geometry/numeric.ts';
import type { Point } from '../geometry/space.ts';
import {
  add,
  direction,
  distance,
  dot,
  type Line,
  midpoint,
  norm,
  scale,
  subtract,
} from '../geometry/vector.ts';
import { type StrandPart, segmentsOf } from '../pattern/strand.ts';

type Polyline = readonly Point<'tile'>[];

/** Which stretch of a strand a piece of it covers. undefined for all of it. */
export function partOf(piece: Polyline, strand: Polyline): StrandPart | undefined {
  const length = segmentsOf(strand).reduce((sum, line) => sum + norm(direction(line)), 0);
  // A flat Star has strands without length. They can't be cut.
  if (length === 0) return undefined;
  const segments = segmentsOf(piece);
  const first = defined(segments[0], 'first segment');
  const last = defined(segments.at(-1), 'last segment');
  const from = round6(positionOf(first[0], first, strand) / length);
  const to = round6(positionOf(last[1], last, strand) / length);
  return from === 0 && to === 1 ? undefined : [from, to];
}

/**
 * How far along a strand a point is, in px. A strand can cross itself, so `segment` tells which part of it the
 * point belongs to.
 */
function positionOf(point: Point<'tile'>, segment: Line<'tile'>, strand: Polyline): number {
  const middle = midpoint(segment);
  let before = 0;
  let nearest = { away: Number.POSITIVE_INFINITY, position: 0 };
  for (const line of segmentsOf(strand)) {
    const away = distance(middle, add(line[0], scale(unit(line), footOn(line, middle))));
    if (away < nearest.away) nearest = { away, position: before + footOn(line, point) };
    before += norm(direction(line));
  }
  return nearest.position;
}

/** px from the start of a line to its point that is nearest to `p`. */
const footOn = (line: Line<'tile'>, p: Point<'tile'>): number =>
  Math.min(norm(direction(line)), Math.max(0, dot(subtract(p, line[0]), unit(line))));

const unit = (line: Line<'tile'>): Point<'tile'> => {
  const along = direction(line);
  const length = norm(along);
  return length === 0 ? along : scale(along, 1 / length);
};
