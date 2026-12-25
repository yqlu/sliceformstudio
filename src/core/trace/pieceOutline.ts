import { defined } from '../brand.ts';
import { samePlace } from '../geometry/vector.ts';
import { type Polyline, type Region, subtract, union, widen } from './clipper.ts';

/** Everything the outline of one visible piece of a strip depends on. */
export interface PieceShape {
  /** Middle line of the piece. */
  readonly line: Polyline;
  /** The piece passes over its own first or last point, so it covers that end itself. */
  readonly coversStart: boolean;
  readonly coversEnd: boolean;
  /** Middle lines of the pieces that pass over its ends, as one line. Empty where there are none. */
  readonly startCover: Polyline;
  readonly endCover: Polyline;
}

/** px. Makes strips touch those that they pass under. */
const CLEARANCE = 0.1;
export const halfWidthFor = (thickness: number): number => thickness / 2 + CLEARANCE;

/** The piece without the parts that are covered by the strips that pass over its ends. */
export function pieceOutline(shape: PieceShape, halfWidth: number): Region {
  const { line, coversStart, coversEnd, startCover, endCover } = shape;
  if (line.length <= 1) return [];
  let region = coversStart || coversEnd ? overOwnEnds(shape, halfWidth) : widen([line], halfWidth);

  const cutAt = (at: Polyline[number], cover: Polyline): Region =>
    widen(endsOn(cover, line) ? around(at, cover) : [cover], halfWidth);
  if (!coversStart) region = subtract(region, cutAt(defined(line[0], 'start'), startCover));
  if (!coversEnd) region = subtract(region, cutAt(defined(line.at(-1), 'end'), endCover));
  return region;
}

/** The piece is in the way of the cover's own ends, so cutting out all of the cover would cut too much. */
function endsOn(cover: Polyline, line: Polyline): boolean {
  const [first, last] = [cover[0], cover.at(-1)];
  if (cover.length < 2 || !first || !last) return false;
  return line.some((p) => samePlace(p, first) || samePlace(p, last));
}

/** Only the segments next to the crossing. */
const around = (at: Polyline[number], cover: Polyline): readonly Polyline[] =>
  cover.flatMap((p, i) => (samePlace(p, at) ? [cover.slice(Math.max(0, i - 1), i + 2)] : []));

/** Cuts the rest of a piece out of the end segments that it passes over. */
function overOwnEnds({ line, coversStart, coversEnd }: PieceShape, halfWidth: number): Region {
  const first = (from: Polyline): Region =>
    subtract(widen([from.slice(0, 2)], halfWidth), widen([from.slice(2)], halfWidth + 0.01));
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
