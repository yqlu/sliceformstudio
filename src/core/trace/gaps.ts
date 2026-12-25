import { defined } from '../brand.ts';
import type { Point } from '../geometry/space.ts';
import { direction, type Line, samePlace, subtract } from '../geometry/vector.ts';
import type { Crossings, Stop } from './crossings.ts';
import type { Section, StripPoint } from './sections.ts';
import type { Strip } from './strip.ts';

/** One side of a gap: the section of a strip between two crossings. */
export interface GapSide {
  readonly strip: number;
  /** Position in the strip's list of sections. */
  readonly section: number;
  /** Middle line, in the direction in which the gap is walked round. */
  readonly line: readonly Point<'group'>[];
}

/**
 * An area between strips. Each side passes over the next one, and the last one over the first: strips take turns between
 * over and under, so a side that goes under at one end is on top at the other.
 */
export interface Gap {
  readonly sides: readonly GapSide[];
}

interface HalfEdge {
  readonly side: GapSide;
  readonly from: number;
  readonly to: number;
  /** Whether the strip passes over at its start and end. null where it crosses nothing. */
  readonly over: { readonly start: boolean | null; readonly end: boolean | null };
}

type Sections = readonly { readonly strip: Strip; readonly sections: readonly Section[] }[];

/** All gaps that have strips all around them and no loose end in them. */
export function findGaps(strips: Sections, crossings: Crossings): readonly Gap[] {
  const halves = halfEdges(strips, crossings);
  const from = new Map<number, number[]>();
  halves.forEach((half, i) => {
    const others = from.get(half.from);
    if (others) others.push(i);
    else from.set(half.from, [i]);
  });
  const next = new Map<number, number>();
  for (const all of from.values()) {
    const around = all
      .map((i) => ({ i, angle: angleOf(defined(halves[i], 'half edge')) }))
      .sort((a, b) => a.angle - b.angle);
    // Who comes in along one of them leaves along the one before.
    around.forEach(({ i }, k) => {
      next.set(twin(i), defined(around.at(k - 1), 'half edge').i);
    });
  }
  const done = new Set<number>();
  return halves.flatMap((_, start) => {
    const ring: number[] = [];
    for (let i = start; !done.has(i); i = defined(next.get(i), 'next half edge')) {
      done.add(i);
      ring.push(i);
    }
    return ring.length > 1 ? (gapWith(ring, halves) ?? []) : [];
  });
}

/** Both directions of a section come one after the other. */
const twin = (i: number): number => (i % 2 === 0 ? i + 1 : i - 1);

function gapWith(ring: readonly number[], halves: readonly HalfEdge[]): Gap | null {
  // With the strips to the right, area is positive for a gap and negative for the outside.
  if (areaIn(ring.flatMap((i) => defined(halves[i], 'half edge').side.line)) <= 0) return null;
  const sides = ring.map((i) => defined(halves[i], 'half edge'));
  if (sides.every(({ over }) => over.start === false && over.end === true)) {
    return { sides: sides.map(({ side }) => side) };
  }
  if (sides.every(({ over }) => over.start === true && over.end === false)) {
    return { sides: ring.map((i) => defined(halves[twin(i)], 'half edge').side).reverse() };
  }
  return null;
}

function areaIn(polygon: readonly Point<'group'>[]): number {
  return polygon.reduce((sum, p, i) => {
    const q = defined(polygon[(i + 1) % polygon.length], 'corner');
    return sum + p.x * q.y - q.x * p.y;
  }, 0);
}

function halfEdges(strips: Sections, crossings: Crossings): readonly HalfEdge[] {
  const places = new Map<Stop, number>();
  let count = 0;
  const placeOf = (stop: Stop | undefined): number => {
    const known = stop && places.get(stop);
    if (known !== undefined) return known;
    count += 1;
    if (stop) for (const one of [stop, ...crossings.across(stop)]) places.set(one, count);
    return count;
  };
  /** null unless exactly two strips cross there, one of them over the other. */
  const isOver = (stop: Stop | undefined): boolean | null => {
    if (!stop) return null;
    const [other, ...more] = crossings.across(stop);
    if (!other || more.length > 0 || stop.onBothLevels || other.onBothLevels) return null;
    const level = ({ strip, position }: Stop) =>
      defined(strips[strip], 'strip').strip.startsOver === (position % 2 === 0);
    return level(stop) === level(other) ? null : level(stop);
  };
  return strips.flatMap(({ sections }, strip) =>
    sections.flatMap((points, section): readonly HalfEdge[] => {
      const line = withoutRepeats(points);
      if (line.length < 2) return [];
      const [start, end] = [points[0], points.at(-1)].map((point) => point && crossings.at(point));
      const [from, to] = [placeOf(start), placeOf(end)];
      const over = { start: isOver(start), end: isOver(end) };
      const side = { strip, section, line };
      return [
        { side, from, to, over },
        {
          side: { ...side, line: line.toReversed() },
          from: to,
          to: from,
          over: { start: over.end, end: over.start },
        },
      ];
    }),
  );
}

const withoutRepeats = (points: readonly StripPoint[]): readonly Point<'group'>[] =>
  points
    .map(({ at }) => at)
    .filter((at, i, all) => {
      const before = all[i - 1];
      return !before || !samePlace(before, at, 1e-6);
    });

function angleOf({ side }: HalfEdge): number {
  const along = subtract(defined(side.line[1], 'second point'), defined(side.line[0], 'start'));
  return Math.atan2(along.y, along.x);
}

/** The segments around a gap, each with the position of the side it is part of. */
export const segmentsAround = ({ sides }: Gap): readonly { line: Line<'group'>; side: number }[] =>
  sides.flatMap(({ line }, side) =>
    line.slice(1).flatMap((to, i) => {
      const from = defined(line[i], 'point');
      const segment: Line<'group'> = [from, to];
      return direction(segment).x === 0 && direction(segment).y === 0 ? [] : [{ line: segment, side }];
    }),
  );
