import { defined } from '../brand.ts';
import { near } from '../geometry/numeric.ts';
import type { Point } from '../geometry/space.ts';
import { cross, direction, dot, scale } from '../geometry/vector.ts';
import { shapeEdges } from '../model/shape.ts';
import type { TileShape } from '../model/tile.ts';
import {
  finishStrands,
  type PathEnd,
  pathEnd,
  type Strand,
  type StrandEnd,
  type StrandPath,
  segmentsOf,
} from './strand.ts';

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
  const edges = shapeEdges(shape);
  let isChanged = false;
  const paths = strands.map((strand): StrandPath => {
    const { start, end, vertices, source, template } = strand;
    const last = vertices.length - 1;
    // A bend right at an edge is a corner like any other, as if the strand had another segment behind the edge.
    const segments = [
      ...(start.bend ? [start.bend.heading] : []),
      ...segmentsOf(vertices).map(direction),
      ...(end.bend ? [scale(end.bend.heading, -1)] : []),
    ];
    const kept = cornersToKeep(segments).map((corner) => (start.bend ? corner - 1 : corner));
    isChanged ||= kept.length < segments.length - 1;
    return {
      start: kept.includes(0) ? pathEnd(start) : straightEnd(start),
      end: kept.includes(last) ? pathEnd(end) : straightEnd(end),
      corners: kept.flatMap((corner) => (corner > 0 && corner < last ? (vertices[corner] ?? []) : [])),
      source,
      ...(template === undefined ? {} : { template }),
    };
  });
  return isChanged ? finishStrands(paths, edges) : strands;
}

const straightEnd = (end: StrandEnd): PathEnd => {
  const { heading: _, ...straight } = pathEnd(end);
  return straight;
};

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
