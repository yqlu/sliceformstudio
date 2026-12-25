import { defined } from '../brand.ts';
import { near } from '../geometry/numeric.ts';
import type { Point } from '../geometry/space.ts';
import { cross, direction, dot } from '../geometry/vector.ts';
import { shapeEdges } from '../model/shape.ts';
import type { TileShape } from '../model/tile.ts';
import { finishStrands, type PathEnd, type Strand, type StrandEnd, segmentsOf } from './strand.ts';

/** Radians. A hair over 4 degrees, because starter/18filler has creases of exactly 4 degrees that have to go. */
const NEARLY_STRAIGHT = (4.0001 * Math.PI) / 180;

/**
 * Removes creases that are too slight to fold. Runs on a tile's uncropped strands, just before tracing: the
 * optimizer and the pattern editor need the corners that the motif has.
 *
 * Crossings are worked out again, because two strands that met exactly in a removed corner didn't cross
 * before and do now. Returns the same list if there is nothing to remove.
 */
export function mergeNearParallel(strands: readonly Strand[], shape: TileShape): readonly Strand[] {
  const corners = strands.map(({ vertices }) =>
    cornersToKeep(segmentsOf(vertices).map(direction)).map((corner) => defined(vertices[corner], 'corner')),
  );
  if (corners.every((kept, i) => kept.length + 2 === strands[i]?.vertices.length)) return strands;
  return finishStrands(
    strands.map((strand, i) => ({
      start: pathEnd(strand.start),
      end: pathEnd(strand.end),
      corners: defined(corners[i], 'corners'),
      source: strand.source,
      ...(strand.template === undefined ? {} : { template: strand.template }),
    })),
    shapeEdges(shape),
  );
}

/**
 * Which corners of a line stay, when stretches whose segments are all within 4 degrees of each other become
 * one straight segment. So a gentle arc of many slight corners keeps some of them. Corner i lies between
 * segments i - 1 and i.
 *
 * Works from both ends inwards, so it doesn't matter from which end the line is read.
 */
function cornersToKeep(
  segments: readonly Point<'tile'>[],
  first = 0,
  last = segments.length - 1,
): readonly number[] {
  const turn = (i: number, j: number) => {
    const [from, to] = [defined(segments[i], 'segment'), defined(segments[j], 'segment')];
    return Math.abs(Math.atan2(cross(from, to), dot(from, to)));
  };
  const isStraight = (from: number, to: number) => {
    const stretch = segments.slice(from, to + 1).map((_, i) => from + i);
    return stretch.every((i) => stretch.every((j) => turn(i, j) < NEARLY_STRAIGHT));
  };
  if (isStraight(first, last)) return [];

  // The first corner that ends the stretch at the start, and the last one that begins the stretch at the end.
  let front = first + 1;
  while (isStraight(first, front)) front++;
  let back = last;
  while (isStraight(back - 1, last)) back--;
  if (front < back) return [front, ...cornersToKeep(segments, front, back - 1), back];

  // Any one corner from back to front will do. Take the one with the same turn on either side, or both if two
  // are equally good: a strand that is its own mirror image has to stay that way.
  const options = Array.from({ length: front - back + 1 }, (_, i) => back + i);
  const imbalance = (corner: number) => Math.abs(turn(first, corner - 1) - turn(corner, last));
  const least = Math.min(...options.map(imbalance));
  return options.filter((corner) => near(imbalance(corner), least, 1e-4));
}

const pathEnd = ({ edge, proportion, point }: StrandEnd): PathEnd => ({
  line: defined(edge, 'edge: merging comes before cropping'),
  proportion,
  point,
});
