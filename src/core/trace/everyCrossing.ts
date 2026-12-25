import { defined } from '../brand.ts';
import { near, TOLERANCE } from '../geometry/numeric.ts';
import { intersect, type Meeting } from '../geometry/segment.ts';
import type { Point } from '../geometry/space.ts';
import { cross, distance, dot, type Line, scale, subtract } from '../geometry/vector.ts';
import {
  findCrossings,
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
      const [here, there] = [spotOn(strands, own, meeting.t), spotOn(strands, other, meeting.u)];
      if (!isOnBoth(meeting) || meetAtEnds(meeting.point, here.end, there.end)) return false;
      if (!passThrough(here, there)) return isWorthCrossing(here, there);
      // Rounding can put a crossing in a corner on both sides of it.
      const place = `${own.strand}/${here.name} ${other.strand}/${there.name}`;
      return atCorners.size < atCorners.add(place).size;
    },
  );
  return strands.map((strand, i) => ({ ...strand, crossings: defined(crossings[i], 'crossings') }));
}

/** A strand near one of its vertices, or near a vertex of the strand that it meets. */
interface Spot {
  /** The same for both segments at a corner. */
  readonly name: string;
  /** The one that meets the other strand, and at a corner also the one on its other side. */
  readonly segments: readonly Line<'tile'>[];
  /** The end of the strand, if that is what is near. */
  readonly end: StrandEnd | null;
  /** Where the strand goes on from here, back to its start and ahead to its end. */
  readonly ways: readonly [Point<'tile'>, Point<'tile'>];
}

function spotOn(strands: readonly Strand[], { strand, segment }: SegmentRef, t: number): Spot {
  const { vertices, start, end } = defined(strands[strand], 'strand');
  const segments = segmentsOf(vertices);
  const line = defined(segments[segment], 'segment');
  const vertex = t < 0.01 ? segment : t > 0.99 ? segment + 1 : null;
  const [before, after] = vertex === null ? [] : [segments[vertex - 1], segments[vertex]];
  if (before && after) {
    const ways = [subtract(before[0], before[1]), subtract(after[1], after[0])] as const;
    return { name: `corner ${vertex}`, segments: [line, line === before ? after : before], end: null, ways };
  }
  const ahead = subtract(line[1], line[0]);
  return {
    name: `segment ${segment}`,
    segments: [line],
    end: vertex === null ? null : vertex === 0 ? start : end,
    ways: [scale(ahead, -1), ahead],
  };
}

/** Rounding can put a meeting in a corner just past the ends of both segments. */
const isOnBoth = ({ t, u }: Meeting<'tile'>): boolean =>
  [t, u].every((position) => -1e-6 < position && position < 1 + 1e-6);

/** Whether a strand comes from one side of the other and leaves on its other side, seen from a little way off. */
function passThrough(here: Spot, there: Spot): boolean {
  const [back, ahead] = here.ways;
  const turn = angleFrom(back, ahead);
  const sides = there.ways.map((way) => {
    const angle = angleFrom(back, way);
    if (Math.min(angle, Math.abs(angle - turn), 2 * Math.PI - angle) < 1e-3) return 'along';
    return angle < turn ? 'left' : 'right';
  });
  return sides.includes('left') && sides.includes('right');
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
  const others = here.segments
    .flatMap((one, i) =>
      there.segments.flatMap((other, j) => (i + j === 0 ? [] : (intersect(one, other) ?? []))),
    )
    .filter(isOnBoth);
  return others.length === 0 || others.some(({ kind }) => kind === 'crossing');
}

/** px */
const AT_END = 0.01;

/** Whether two strands meet where both of them end, so that the ends say whether they cross. */
function meetAtEnds(at: Point<'tile'>, one: StrandEnd | null, other: StrandEnd | null): boolean {
  if (one === null || other === null) return false;
  const areHere = [one, other].every((end) => distance(end.point, at) < AT_END);
  if (one.edge === null && other.edge === null) return areHere && one.crosses && other.crosses;
  const isSameEdge = one.edge === other.edge;
  return areHere || (isSameEdge && near(one.proportion, other.proportion, TOLERANCE.proportion));
}
