import { defined } from '../brand.ts';
import type { Point } from '../geometry/space.ts';
import { add, cross, distance, dot, scale, subtract } from '../geometry/vector.ts';
import { BORDER } from '../tolerances.ts';
import { bluntEdge } from './gaps.ts';
import { type Edge, inwards } from './wavefront.ts';

type At = Point<'group'>;

/** Edges that lead around, with the first one once more, so that no bend is missing. */
export function closedUp(edges: readonly Edge[]): readonly Edge[] {
  const [first, last] = [defined(edges[0], 'edge'), defined(edges.at(-1), 'edge')];
  return [...edges, ...bluntEdge(last, first), first];
}

/**
 * The corners of the border along edges in full width. On the inner side of a bend, where the next one is too close for that, it
 * goes to the bend and back. So it crosses itself, and what it goes round is the strip.
 */
export const bendsInFull = (edges: readonly Edge[], width: number): readonly At[] =>
  edges.slice(1).flatMap((after, i) => {
    const before = defined(edges[i], 'edge');
    if (isStraight(before, after)) return [];
    const turned = cross(before.along, after.along);
    const used = (width * turned) / (1 + dot(before.along, after.along));
    const isClose = [before, after].some(({ from, to }) => used > distance(from, to) / 2);
    if (!isClose) return [meetingOf(before, after, width)];
    const [last, first] = [before, after].map((edge) => add(before.to, scale(inwards(edge), width))) as [
      At,
      At,
    ];
    return [last, before.to, first];
  });

/** A corner on the border of a strip, between two of its edges. */
interface Bend {
  readonly before: Edge;
  readonly after: Edge;
  readonly width: number;
  readonly at: At;
}

/**
 * The corners of the border along edges, on its way from one point to another. Bends that aren't between them don't count, but
 * null lets all of them count. `widthAt` gives the half width at a bend.
 */
export function bendsBetween(
  start: At | null,
  edges: readonly Edge[],
  end: At | null,
  widthAt: (bend: number, at: At) => number,
): readonly At[] {
  const bendAt = (before: Edge, after: Edge, width: number): Bend => ({
    ...{ before, after, width },
    at: meetingOf(before, after, width),
  });
  let bends = edges.slice(1).flatMap((after, i) => {
    const before = defined(edges[i], 'edge');
    return isStraight(before, after) ? [] : [bendAt(before, after, widthAt(i + 1, before.to))];
  });
  for (;;) {
    // Between two of them, a border gets shorter until nothing of it is left. Then those beside it meet.
    const places = [start, ...bends.map(({ at }) => at), end];
    const gone = places.findIndex((at, i) => {
      const [last, along] = [places[i - 1], (bends[i - 1]?.before ?? bends[i - 2]?.after)?.along];
      return at && last && along && dot(subtract(at, last), along) < -BORDER.width;
    });
    if (gone < 0) return bends.map(({ at }) => at);
    const [last, next] = [bends[gone - 2], bends[gone - 1]];
    const both = last && next ? [bendAt(last.before, next.after, (last.width + next.width) / 2)] : [];
    bends = bends.toSpliced(Math.max(0, gone - 2), both.length + 1, ...both);
  }
}

const isStraight = (a: Edge, b: Edge): boolean =>
  Math.abs(cross(a.along, b.along)) < BORDER.parallel && dot(a.along, b.along) > 0;

/** Where the borders along two edges meet at a width. */
function meetingOf(a: Edge, b: Edge, width: number): At {
  const [n, m] = [inwards(a), inwards(b)];
  const turned = cross(n, m);
  if (Math.abs(turned) < BORDER.nothing) return add(a.to, scale(n, width));
  const [p, q] = [dot(n, a.from) + width, dot(m, b.from) + width];
  return { x: (p * m.y - q * n.y) / turned, y: (q * n.x - p * m.x) / turned };
}
