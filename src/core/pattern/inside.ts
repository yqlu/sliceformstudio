import { defined } from '../brand.ts';
import { contains } from '../geometry/polygon.ts';
import { distanceToSegment, intersect } from '../geometry/segment.ts';
import type { Point } from '../geometry/space.ts';
import { alongEdge, midpoint } from '../geometry/vector.ts';
import { shapeEdges, shapeVertices } from '../model/shape.ts';
import type { TileShape } from '../model/tile.ts';
import { type Strand, segmentsOf } from './strand.ts';

/** px. A strand can run along the border, where rounding puts it on either side. */
const ON_BORDER = 0.01;

/** Whether strands stay within the tile, which a motif needs before it can be used. They may touch the border. */
export function strandsInside(shape: TileShape, strands: readonly Strand[]): boolean {
  const outline = shapeVertices(shape);
  const edges = shapeEdges(shape);
  // Written so that a corner that is not a number counts as outside.
  const isInside = (p: Point<'tile'>) =>
    contains(outline, p) || edges.some((edge) => distanceToSegment(p, edge) <= ON_BORDER);
  return strands.every(({ vertices }) =>
    segmentsOf(vertices).every((segment) => {
      // Between two places where it meets the border, a segment is either inside or outside. Near a corner of
      // the tile, `intersect` also returns places just before the segment starts or after it ends.
      const meetings = edges
        .flatMap((edge) => intersect(segment, edge)?.t ?? [])
        .filter((t) => 0 < t && t < 1);
      const stops = [0, ...meetings, 1].sort((a, b) => a - b).map((t) => alongEdge(segment, 1 - t));
      return stops.slice(1).every((stop, i) => isInside(midpoint([defined(stops[i], 'stop'), stop])));
    }),
  );
}
