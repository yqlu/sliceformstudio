import { type StrandIndex, strandIndex } from '../brand.ts';
import { distanceToSegment } from '../geometry/segment.ts';
import { type Affine, apply, type Point } from '../geometry/space.ts';
import { distance } from '../geometry/vector.ts';
import type { Successor } from '../model/colors.ts';
import { type Strand, segmentsOf } from '../pattern/strand.ts';

/** px. A strand may move this far when its tile gets an exact shape. Its corners can move more than those of the tile. */
const STRAND_TOLERANCE = 0.5;

/**
 * For each strand of a tile, the one that runs in the same place since the tile has an exact shape. null if they
 * can't all be matched, so that the motif would look different. `toMeasured` leads from the frame of the exact shape
 * to that of the measured one.
 */
export function findSuccessors(
  measured: readonly Strand[],
  exact: readonly Strand[],
  toMeasured: Affine<'tile', 'tile'>,
): readonly Successor[] | null {
  if (measured.length !== exact.length) return null;
  const lines = exact.map(({ vertices }) => vertices.map((vertex) => apply(toMeasured, vertex)));
  const pairs = measured.flatMap(({ vertices }, old) =>
    lines.flatMap((line, i) =>
      [false, true]
        .map((reversed) => ({
          old,
          strand: strandIndex(i),
          reversed,
          apart: farthestApart(vertices, reversed ? line.toReversed() : line),
        }))
        .filter(({ apart }) => apart < STRAND_TOLERANCE),
    ),
  );
  const successors = new Map<number, Successor>();
  const taken = new Set<StrandIndex>();
  for (const { old, strand, reversed } of pairs.sort((a, b) => a.apart - b.apart)) {
    if (successors.has(old) || taken.has(strand)) continue;
    successors.set(old, { strand, reversed });
    taken.add(strand);
  }
  const found = measured.flatMap((_, old) => successors.get(old) ?? []);
  return found.length === measured.length ? found : null;
}

type Polyline = readonly Point<'tile'>[];

/**
 * How far two strands are apart where they are the farthest. They can have a different number of corners, if a piece
 * is so short that it is gone in an exact shape.
 */
function farthestApart(a: Polyline, b: Polyline): number {
  const [from, to] = [a[0], a.at(-1)];
  const [otherFrom, otherTo] = [b[0], b.at(-1)];
  if (!from || !to || !otherFrom || !otherTo) return Number.POSITIVE_INFINITY;
  const ends = Math.max(distance(from, otherFrom), distance(to, otherTo));
  return ends < STRAND_TOLERANCE ? Math.max(ends, farthestFrom(a, b), farthestFrom(b, a)) : ends;
}

const farthestFrom = (line: Polyline, vertices: Polyline): number =>
  Math.max(
    ...vertices.map((vertex) =>
      Math.min(...segmentsOf(line).map((segment) => distanceToSegment(vertex, segment))),
    ),
  );
