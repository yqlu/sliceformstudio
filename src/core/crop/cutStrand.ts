import { defined } from '../brand.ts';
import { sortedBy } from '../geometry/numeric.ts';
import { contains, type Polygon } from '../geometry/polygon.ts';
import { intersect } from '../geometry/segment.ts';
import type { Point } from '../geometry/space.ts';
import { type Line, midpoint, samePlace } from '../geometry/vector.ts';
import { type PathEnd, type Strand, type StrandEnd, type StrandPath, segmentsOf } from '../pattern/strand.ts';

type Piece = Pick<StrandPath, 'start' | 'corners' | 'end'>;

/** The crop region as one tile sees it. */
export interface TileCrop {
  readonly hull: Polygon<'tile'>;
  /** The sides of the hull. Where two of them meet on a strand, the first in this list cuts it. */
  readonly lines: readonly Line<'tile'>[];
  /** Number of the first crop line, for PathEnd. The tile's edges come before it. */
  readonly firstLine: number;
}

/**
 * The pieces of an uncropped strand that are inside the crop region, from its start to its end.
 *
 * Goes from corner to corner like the legacy app, which decides by the corners and the middle of each segment
 * and by the first crop line it meets. A piece can therefore get lost, in three cases that no bundled design
 * has:
 * - a segment that cuts across a corner of the region, but whose middle is outside
 * - a segment that begins on one crop line and leaves through another. Rounding decides whether it is lost.
 * - a segment that comes in through a corner of the region and leaves again. It becomes a piece of length 0,
 *   whose angles mean nothing and can be NaN.
 */
export function cutStrand(strand: Strand, crop: TileCrop): readonly Piece[] {
  const inside = (p: Point<'tile'>) => contains(crop.hull, p);
  const strandStart = pathEnd(strand.start);
  const strandEnd = pathEnd(strand.end);
  const segments = segmentsOf(strand.vertices);

  const pieces: Piece[] = [];
  let open: Omit<Piece, 'end'> | null = inside(strandStart.point)
    ? { start: strandStart, corners: [] }
    : null;
  for (const [i, segment] of segments.entries()) {
    const [from, to] = segment;
    const isLast = i === segments.length - 1;
    // Within a pixel of its own end, a strand keeps that end and doesn't get one on the crop line.
    const startAt = (cut: PathEnd) => (i === 0 && samePlace(cut.point, from) ? strandStart : cut);
    const endAt = (cut: PathEnd) => (isLast && samePlace(cut.point, to) ? strandEnd : cut);

    if (open) {
      const cut = inside(to) ? undefined : cutsAcross(segment, crop)[0];
      if (!cut) {
        // Also when `to` is outside but nothing is in between. Then the segment runs along a crop line.
        if (isLast) pieces.push({ ...open, end: strandEnd });
        else open = { ...open, corners: [...open.corners, to] };
        continue;
      }
      if (!samePlace(cut.point, open.corners.at(-1) ?? open.start.point)) {
        pieces.push({ ...open, end: endAt(cut) });
      } else if (open.corners.length > 0) {
        // The last corner is on the crop line, so the piece ends there.
        pieces.push({ ...open, corners: open.corners.slice(0, -1), end: cut });
      }
      open = null;
    } else if (inside(to)) {
      const [cut] = cutsAcross(segment, crop);
      if (!cut) continue;
      const atCorner = samePlace(cut.point, to);
      if (!isLast) open = { start: startAt(cut), corners: atCorner ? [] : [to] };
      else if (!atCorner) pieces.push({ start: startAt(cut), corners: [], end: strandEnd });
    } else if (inside(midpoint(segment))) {
      const [cutIn, cutOut] = cutsAcross(segment, crop);
      if (cutIn && cutOut) pieces.push({ start: startAt(cutIn), corners: [], end: endAt(cutOut) });
    }
  }
  return pieces;
}

const pathEnd = ({ edge, proportion, point }: StrandEnd): PathEnd => ({
  line: defined(edge, 'edge: only uncropped strands can be cropped'),
  proportion,
  point,
});

/**
 * Where a segment meets the crop lines, in order. Includes points up to 1% beyond the end of either, because
 * strands often start or bend exactly on a crop line.
 */
function cutsAcross(segment: Line<'tile'>, { lines, firstLine }: TileCrop): readonly PathEnd[] {
  const meetings = lines.flatMap((line, i) => {
    const meeting = intersect(segment, line);
    return meeting ? [{ ...meeting, line: firstLine + i }] : [];
  });
  return sortedBy(meetings, ({ t }) => t).map(({ line, u, point }) => ({ line, proportion: u, point }));
}
