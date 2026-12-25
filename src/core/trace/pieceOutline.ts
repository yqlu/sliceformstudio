import { defined } from '../brand.ts';
import { type Polyline, type Region, subtract, union, widen } from './clipper.ts';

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
    // One that is all in one place covers nothing.
    const cut = [...(coversStart ? [] : startCovers), ...(coversEnd ? [] : endCovers)]
      .filter((cover) => cover.length >= 2)
      .flatMap(inFull);
    return cut.length > 0 ? subtract(region, cut) : region;
  };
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
