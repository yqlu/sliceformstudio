import { defined } from '../brand.ts';
import { contains } from '../geometry/polygon.ts';
import { add, subtract as difference, distance, norm, samePlace, scale } from '../geometry/vector.ts';
import { APART } from '../tolerances.ts';
import { intersect, type Polyline, type Region, subtract, union, widen } from './clipper.ts';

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

/** px. Keeps a seam from showing where two areas meet. */
export const OVERLAP = 0.01;

interface PieceOutliner {
  readonly outline: (shape: PieceShape) => Region;
  /** Without anything cut out. */
  readonly inFull: (line: Polyline) => Region;
}

/**
 * Draws pieces without the parts that are covered by those that pass over their ends. Widening a line takes most
 * of the time, so it happens only once for each: pass the same object for a piece and for what it covers.
 */
export function pieceOutliner(halfWidth: number): PieceOutliner {
  const widened = new Map<Polyline, Region>();
  const inFull = (line: Polyline): Region => {
    const region = widened.get(line) ?? widen([line], halfWidth);
    widened.set(line, region);
    return region;
  };
  const outline = (shape: PieceShape): Region => {
    const { line, coversStart, coversEnd, startCovers, endCovers } = shape;
    const [start, end] = [line[0], line.at(-1)];
    if (!start || !end || line.length < 2) return [];
    const region = coversStart || coversEnd ? overOwnEnds(shape, halfWidth) : inFull(line);
    const coverAt = (from: Polyline, covers: readonly Polyline[]): Region =>
      covers.flatMap((cover) => {
        // All of it is in one place, so it covers nothing.
        if (cover.length < 2) return [];
        const ends = endsNotAbove(cover, from);
        return ends.length > 0 ? cutAtStart(from, inFull(cover), ends, halfWidth) : inFull(cover);
      });
    const cut = [
      ...(coversStart ? [] : coverAt(line, startCovers)),
      ...(coversEnd ? [] : coverAt(line.toReversed(), endCovers)),
    ];
    return cut.length > 0 ? subtract(region, cut) : region;
  };
  return { outline, inFull };
}

/** The ends of the cover that are on the piece, other than at its start. The cover isn't above the piece there. */
function endsNotAbove(cover: Polyline, line: Polyline): readonly Polyline[] {
  return [cover, cover.toReversed()].filter(
    ([end]) => end && line.slice(1).some((p) => samePlace(p, end, APART)),
  );
}

/**
 * What a piece loses at its start, if `ends` of its cover are on it. The two strips cross twice in a row then, and
 * all of the cover would cut a hole where the piece is on top. If the strips are so wide that both crossings run into
 * each other, each one decides on its own side of the middle.
 */
function cutAtStart(line: Polyline, cover: Region, ends: readonly Polyline[], halfWidth: number): Region {
  const start = defined(line[0], 'start');
  // A little larger, so that no seam shows.
  const larger = (of: Polyline) =>
    widen([longer(of.toReversed()).toReversed()].map(longer), halfWidth + OVERLAP);
  const whole = defined(ends[0], 'end of the cover');
  const onTop = intersect(larger(line), larger(whole)).flatMap((overlap): Region => {
    // Either the other crossing, or the strips only touch there.
    if (!contains(overlap, besideStart(line, halfWidth))) return [overlap];
    return ends
      .filter((end) => contains(overlap, besideStart(end, halfWidth)))
      .flatMap((end) => intersect([overlap], [nearerTo(defined(end[0], 'end'), start, overlap)]));
  });
  return subtract(cover, onTop);
}

/** Begins a little earlier. An additional point there would be so close that rounding turns the end of the strip. */
function longer(line: Polyline): Polyline {
  const [start, next] = [defined(line[0], 'start'), defined(line[1], 'second point')];
  return [add(start, scale(difference(start, next), OVERLAP / distance(start, next))), ...line.slice(1)];
}

/** A point inside a strip of this middle line, close to its start, which itself is on the border. */
function besideStart(line: Polyline, halfWidth: number): Polyline[number] {
  const [start, next] = [defined(line[0], 'start'), defined(line[1], 'second point')];
  const along = difference(next, start);
  return add(start, scale(along, Math.min(0.5, halfWidth / 2 / norm(along))));
}

/** A square that has the part of a polygon that is nearer to `one` than to `other`. */
function nearerTo(one: Polyline[number], other: Polyline[number], polygon: Polyline): Polyline {
  const middle = scale(add(one, other), 0.5);
  const size = Math.max(...polygon.map((p) => distance(p, middle)));
  const back = scale(difference(one, other), size / distance(one, other));
  const side = { x: -back.y, y: back.x };
  const [left, right] = [add(middle, side), difference(middle, side)];
  return [left, right, add(right, back), add(left, back)];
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
