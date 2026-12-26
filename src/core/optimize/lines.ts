import { defined, type StrandIndex, strandIndex } from '../brand.ts';
import { distanceToSegment } from '../geometry/segment.ts';
import type { Point } from '../geometry/space.ts';
import { distance, type Line } from '../geometry/vector.ts';
import type { DrawnDef } from '../model/tile.ts';
import type { Stop } from '../pattern/strand.ts';
import { strandStops } from './trial.ts';

/** A part of a strand without a corner, in the places that segments are counted in. See SegmentRef. */
export interface StrandPart {
  readonly strand: StrandIndex;
  readonly from: number;
  readonly to: number;
}

/** The straight pieces of all strands of a definition, each from corner to corner. */
export const linesOf = (def: DrawnDef): readonly StrandPart[] =>
  strandStops(def).flatMap(({ stops }, i) => {
    const strand = strandIndex(i);
    const corners = [...stops.keys()].filter((stop) => isCorner(stops, stop));
    return corners.slice(1).map((to, n) => ({ strand, from: defined(corners[n], 'corner'), to }));
  });

/** The ends of a strand count as corners. */
const isCorner = (stops: readonly Stop[], i: number): boolean =>
  i === 0 || i === stops.length - 1 || stops[i]?.crossing === false;

export const endsOf = (def: DrawnDef, { strand, from, to }: StrandPart): Line<'tile'> => [
  stopAt(def, strand, from),
  stopAt(def, strand, to),
];

const stopAt = (def: DrawnDef, strand: StrandIndex, stop: number): Point<'tile'> =>
  defined(strandStops(def)[strand]?.stops[stop], 'stop').point;

/** The line that is nearest to a place, if one is within reach. */
export function nearestLine(
  def: DrawnDef,
  at: Point<'tile'>,
  reach: number,
): { readonly line: StrandPart; readonly far: number } | null {
  let nearest: { readonly line: StrandPart; readonly far: number } | null = null;
  for (const line of linesOf(def)) {
    const far = distanceToSegment(at, endsOf(def, line));
    if (far < (nearest?.far ?? reach)) nearest = { line, far };
  }
  return nearest;
}

export type LineEnd = 'from' | 'to';

/** Where an end of a line can go: to all crossings between the corners around it, but not past its other end. */
export function placesFor(
  def: DrawnDef,
  { strand, from, to }: StrandPart,
  end: LineEnd,
): readonly { readonly line: StrandPart; readonly at: Point<'tile'> }[] {
  const whole = defined(
    linesOf(def).find((line) => line.strand === strand && line.from <= from && to <= line.to),
    'line',
  );
  const [first, last] = end === 'from' ? [whole.from, to - 1] : [from + 1, whole.to];
  return Array.from({ length: last - first + 1 }, (_, i) => ({
    line: { strand, from, to, [end]: first + i },
    at: stopAt(def, strand, first + i),
  }));
}

/** The line with one of its ends at the crossing or corner that is nearest to a place. */
export const withEndAt = (def: DrawnDef, line: StrandPart, end: LineEnd, at: Point<'tile'>): StrandPart =>
  placesFor(def, line, end).reduce((nearest, place) =>
    distance(place.at, at) < distance(nearest.at, at) ? place : nearest,
  ).line;
