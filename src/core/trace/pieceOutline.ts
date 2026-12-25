import { defined } from '../brand.ts';
import { polygonArea } from '../geometry/polygon.ts';
import { add, subtract as difference, distance, samePlace, scale } from '../geometry/vector.ts';
import { APART } from '../tolerances.ts';
import { type Polyline, type Region, subtract, union, widen } from './clipper.ts';

/** px² */
const SMALLEST = 0.01;
/** Without slivers, which rounding leaves where areas are cut. They can't be seen, but their outlines can. */
export const visible = (region: Region): Region =>
  region.filter((polygon) => polygonArea(polygon) > SMALLEST);

/** Everything the outline of one visible piece of a strip depends on, besides its width. */
export interface PieceShape {
  /** Middle line of the piece. */
  readonly line: Polyline;
  /** The piece passes over its own first or last point, so it covers that end itself. */
  readonly coversStart: boolean;
  readonly coversEnd: boolean;
  /** Middle lines of the pieces that pass over its ends. */
  readonly startCovers: readonly Polyline[];
  readonly endCovers: readonly Polyline[];
}

/** px. Makes strips touch those that they pass under. */
const CLEARANCE = 0.1;
export const halfWidthFor = (thickness: number): number => thickness / 2 + CLEARANCE;
export const thicknessFor = (halfWidth: number): number => Math.max(0, 2 * (halfWidth - CLEARANCE));

/** px. Keeps a seam from showing where two areas meet. */
const OVERLAP = 0.01;

/**
 * Draws pieces without the parts that are covered by those that pass over their ends, and without looking at what else is
 * around them. Widening a line takes most of the time, so it happens only once for each: pass the same object for a piece and
 * for what it covers.
 */
export function pieceOutliner(halfWidth: number): (shape: PieceShape) => Region {
  const widened = new Map<Polyline, Region>();
  const inFull = (line: Polyline): Region => {
    const region = widened.get(line) ?? widen([line], halfWidth);
    widened.set(line, region);
    return region;
  };
  return (shape) => {
    const { line, coversStart, coversEnd, startCovers, endCovers } = shape;
    if (line.length < 2) return [];
    const region = coversStart || coversEnd ? overOwnEnds(shape, halfWidth) : inFull(line);
    const cut = [
      ...(coversStart ? [] : startCovers.map((cover) => coverAtStart(cover, line))),
      ...(coversEnd ? [] : endCovers.map((cover) => coverAtStart(cover, line.toReversed()))),
    ]
      // One that is all in one place covers nothing.
      .filter((cover) => cover.length >= 2)
      .flatMap(inFull);
    return cut.length > 0 ? visible(subtract(region, cut)) : region;
  };
}

/**
 * The part of a cover that counts for the start of a piece. Where two strips cross twice in a row, the piece is on top at the
 * other crossing, so the cover ends halfway to there.
 */
function coverAtStart(cover: Polyline, piece: Polyline): Polyline {
  const start = defined(piece[0], 'start');
  const isOnPiece = (end: Polyline[number] | undefined) =>
    end !== undefined && piece.slice(1).some((point) => samePlace(point, end, APART));
  const left = isOnPiece(cover[0]) ? fromHalfway(cover, start) : cover;
  return isOnPiece(cover.at(-1)) ? fromHalfway(left.toReversed(), start).toReversed() : left;
}

/** A line without the first half of the way to a point on it. */
function fromHalfway(line: Polyline, to: Polyline[number]): Polyline {
  const nearest = Math.min(...line.map((point) => distance(point, to)));
  const way = line.slice(0, line.findIndex((point) => distance(point, to) === nearest) + 1);
  const lengths = way.slice(1).map((point, i) => distance(defined(way[i], 'point'), point));
  let left = lengths.reduce((a, b) => a + b, 0) / 2;
  for (const [i, length] of lengths.entries()) {
    if (left < length) {
      const [from, next] = [defined(way[i], 'point'), defined(way[i + 1], 'point')];
      return [add(from, scale(difference(next, from), left / length)), ...line.slice(i + 1)];
    }
    left -= length;
  }
  return line;
}

/** Cuts the rest of a piece out of the end segments that it passes over. */
function overOwnEnds({ line, coversStart, coversEnd }: PieceShape, halfWidth: number): Region {
  const first = (from: Polyline): Region =>
    subtract(widen([from.slice(0, 2)], halfWidth), widen([from.slice(2)], halfWidth + OVERLAP));
  let rest = line;
  if (coversStart) rest = afterStart(rest);
  if (coversEnd) rest = afterStart(rest.toReversed()).toReversed();
  return union(
    [...(coversStart ? first(line) : []), ...(coversEnd ? first(line.toReversed()) : [])],
    widen([rest], halfWidth),
  );
}

/** Without the first segment, except for a little bit that keeps a seam from showing. */
function afterStart(line: Polyline): Polyline {
  const [first, second] = [defined(line[0], 'start'), defined(line[1], 'second point')];
  const before = {
    x: second.x + 0.01 * (first.x - second.x),
    y: second.y + 0.01 * (first.y - second.y),
  };
  return [before, ...line.slice(1)];
}
