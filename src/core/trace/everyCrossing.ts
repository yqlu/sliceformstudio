import { defined } from '../brand.ts';
import { near, TOLERANCE } from '../geometry/numeric.ts';
import { distanceToSegment, intersect } from '../geometry/segment.ts';
import type { Point } from '../geometry/space.ts';
import { cross, distance, dot, type Line, samePlace, scale, subtract } from '../geometry/vector.ts';
import {
  findCrossings,
  hasAngle,
  type SegmentRef,
  type Strand,
  type StrandEnd,
  segmentsOf,
} from '../pattern/strand.ts';

/**
 * Adds the crossings within 1% of a corner or an end of a strand. Motifs leave them out, and cropping can bring an
 * end that close to any crossing. Strips cross there all the same and need their slits.
 */
export function withEveryCrossing(strands: readonly Strand[]): readonly Strand[] {
  const atCorners = new Set<string>();
  const crossings = findCrossings(
    strands.map(({ vertices }) => vertices),
    ({ meeting, own, other }) => {
      const { point, t, u } = meeting;
      const [here, there] = [spotOn(strands, own, t, point), spotOn(strands, other, u, point)];
      if (!isOn(point, here.segments[0]) || !isOn(point, there.segments[0])) return false;
      if (here.ends.some((one) => there.ends.some((end) => meetAtEnds(point, one, end)))) return false;
      const [from, to] = sidesOf(here, there);
      if (from === null || to === null) return false;
      if (from === to) return isWorthCrossing(here, there);
      // Rounding can put a crossing in a corner on both sides of it.
      const place = `${own.strand}/${here.name} ${other.strand}/${there.name}`;
      return atCorners.size < atCorners.add(place).size;
    },
  );
  const complete = strands.map((strand, i) => ({ ...strand, crossings: defined(crossings[i], 'crossings') }));
  return complete.map((strand, i) => ({
    ...strand,
    start: endOf(complete, i, true),
    end: endOf(complete, i, false),
  }));
}

/** A strand near one of its vertices, or near a vertex of the strand that it meets. */
interface Spot {
  /** The same for both segments at a corner. */
  readonly name: string;
  /** The one that meets the other strand, and at a corner also the one on its other side. */
  readonly segments: readonly [Line<'tile'>, ...Line<'tile'>[]];
  /** The ends of the strand that are near. */
  readonly ends: readonly StrandEnd[];
  /** Where the strand goes on from here, back to its start and ahead to its end. */
  readonly ways: readonly [Point<'tile'>, Point<'tile'>];
}

function spotOn(
  strands: readonly Strand[],
  { strand, segment }: SegmentRef,
  t: number,
  at: Point<'tile'>,
): Spot {
  const { vertices, start, end } = defined(strands[strand], 'strand');
  const segments = segmentsOf(vertices);
  const line = defined(segments[segment], 'segment');
  const vertex = t < 0.01 ? segment : t > 0.99 ? segment + 1 : null;
  // A strand can also have a corner right at its end. Files have some that are 0.001 px from it.
  const ends = [start, end].filter(
    ({ point }, i) => vertex === (i === 0 ? 0 : segments.length) || distance(point, at) < ON_LINE,
  );
  const [before, after] = vertex === null ? [] : [segments[vertex - 1], segments[vertex]];
  if (before && after) {
    const ways = [subtract(before[0], before[1]), subtract(after[1], after[0])] as const;
    return { name: `corner ${vertex}`, segments: [line, line === before ? after : before], ends, ways };
  }
  const ahead = subtract(line[1], line[0]);
  return { name: `segment ${segment}`, segments: [line], ends, ways: [scale(ahead, -1), ahead] };
}

/**
 * px. A strand can run along a crop line at this distance, and then a strand that is cut there ends just beside it.
 * Rounding does the same in corners.
 */
const ON_LINE = 0.02;

/** Segments that are parallel but for rounding meet anywhere, so look at both when they are said to meet. */
const isOn = (point: Point<'tile'>, line: Line<'tile'>): boolean => distanceToSegment(point, line) < ON_LINE;

type Side = 'left' | 'right' | null;

/**
 * On which side of the first strand the other one comes and goes, seen from a little way off. null where it runs
 * along the first one. Two strands on top of each other cross nowhere in particular.
 */
function sidesOf(here: Spot, there: Spot): readonly [Side, Side] {
  const [back, ahead] = here.ways;
  const turn = angleFrom(back, ahead);
  const sideOf = (way: Point<'tile'>): Side => {
    const angle = angleFrom(back, way);
    if (Math.min(angle, Math.abs(angle - turn), 2 * Math.PI - angle) < 1e-3) return null;
    return angle < turn ? 'left' : 'right';
  };
  return [sideOf(there.ways[0]), sideOf(there.ways[1])];
}

/** Radians, from 0 to 2π. */
function angleFrom(a: Point<'tile'>, b: Point<'tile'>): number {
  const angle = Math.atan2(cross(a, b), dot(a, b));
  return angle < 0 ? angle + 2 * Math.PI : angle;
}

/**
 * For a corner that sticks out past another strand, which crosses it on both sides. If both crossings are this close
 * to the corner, it only just touches the strand, and slits would be in the way. Otherwise both count.
 */
function isWorthCrossing(here: Spot, there: Spot): boolean {
  const others = here.segments.flatMap((one, i) =>
    there.segments.flatMap((other, j) => {
      const meeting = i + j === 0 ? null : intersect(one, other);
      return meeting && isOn(meeting.point, one) && isOn(meeting.point, other) ? [meeting] : [];
    }),
  );
  return others.length === 0 || others.some(({ kind }) => kind === 'crossing');
}

/** Whether two strands meet where both of them end, so that the ends say whether they cross. */
function meetAtEnds(at: Point<'tile'>, one: StrandEnd, other: StrandEnd): boolean {
  const areHere = [one, other].every((end) => distance(end.point, at) < ON_LINE);
  if (one.edge === null && other.edge === null) return areHere && one.crosses && other.crosses;
  return areHere || isSamePlace(one, other);
}

/**
 * px. Ends that are further apart are not at one place of a crop line. Strands count as crossing there within
 * 0.001 of the line, which is this much if the line is 10000 px long.
 */
const CROP_LINE_REACH = 10;

/** Whether two ends of strands in one tile are at the same place of an edge or crop line. */
export const isSamePlace = (one: StrandEnd, other: StrandEnd): boolean =>
  one.edge === other.edge &&
  near(one.proportion, other.proportion, TOLERANCE.proportion) &&
  samePlace(one.point, other.point, CROP_LINE_REACH);

/**
 * Strands that cross right before a crop line can end so close to each other that their ends count as crossing as
 * well. They cross only once, so then those are plain ends.
 */
function endOf(strands: readonly Strand[], strand: number, atStart: boolean): StrandEnd {
  const own = defined(strands[strand], 'strand');
  const end = atStart ? own.start : own.end;
  if (end.edge !== null || !end.crosses) return end;
  const crosses = strands.some((other, i) =>
    [other.start, other.end].some(
      (otherEnd, j) =>
        otherEnd !== end &&
        hasAngle(otherEnd) &&
        isSamePlace(end, otherEnd) &&
        !(lastSegmentCrosses(own, atStart, i) && lastSegmentCrosses(other, j === 0, strand)),
    ),
  );
  return { ...end, crosses };
}

/** Whether the segment that leads to an end of a strand crosses another strand. */
const lastSegmentCrosses = ({ vertices, crossings }: Strand, atStart: boolean, other: number): boolean =>
  crossings.some((c) => c.other === other && c.segment === (atStart ? 0 : vertices.length - 2));
