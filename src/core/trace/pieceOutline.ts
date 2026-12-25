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
  let region: Region;
  if (coversStart) region = overOwnStart(line, halfWidth);
  // Legacy quirk: of a piece that covers both of its ends, only one end is cut out.
  else if (coversEnd) region = overOwnStart(line.toReversed(), halfWidth);
  else region = widen([line], halfWidth);

  const cutAt = (at: Polyline[number], cover: Polyline): Region =>
    widen(endsOn(cover, line) ? around(at, cover) : [withoutDoubledEnd(cover)], halfWidth);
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

/** Only the segments next to the crossing. Like the legacy app, this skips the first point of the cover. */
const around = (at: Polyline[number], cover: Polyline): readonly Polyline[] =>
  cover.flatMap((p, i) => (i > 0 && samePlace(p, at) ? [cover.slice(i - 1, i + 2)] : []));

/** Cuts the rest of a piece out of its first segment and then puts it back. */
function overOwnStart(line: Polyline, halfWidth: number): Region {
  const [first, second] = [defined(line[0], 'start'), defined(line[1], 'second point')];
  const rest = widen([line.slice(2)], halfWidth + 0.01);
  const firstSegment = subtract(widen([[first, second]], halfWidth), rest);
  // Start a little before the second point, so that the two parts overlap and leave no seam.
  const before = {
    x: second.x + 0.01 * (first.x - second.x),
    y: second.y + 0.01 * (first.y - second.y),
  };
  return union(firstSegment, widen([[before, ...line.slice(1)]], halfWidth));
}

/** A strip without extensions has its ends twice, and so has one where three strands cross in one point. */
export function withoutDoubledEnd(line: Polyline): Polyline {
  const same = (a: Polyline[number] | undefined, b: Polyline[number] | undefined) =>
    a !== undefined && b !== undefined && a.x === b.x && a.y === b.y;
  if (line.length < 2) return line;
  if (same(line[0], line[1])) return line.slice(1);
  if (same(line.at(-1), line.at(-2))) return line.slice(0, -1);
  return line;
}
