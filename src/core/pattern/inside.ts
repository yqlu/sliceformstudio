import { defined } from '../brand.ts';
import { contains } from '../geometry/polygon.ts';
import { distanceToSegment, intersect } from '../geometry/segment.ts';
import type { Point } from '../geometry/space.ts';
import { alongEdge, type Line } from '../geometry/vector.ts';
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
    segmentsOf(vertices).every((piece) => middlesOfParts(shape, piece).every(isInside)),
  );
}

/**
 * The tile's border cuts a straight piece into parts that are either inside or outside. This returns the middle
 * of each.
 */
export function middlesOfParts(shape: TileShape, piece: Line<'tile'>): readonly Point<'tile'>[] {
  const cuts = shapeEdges(shape)
    .flatMap((edge) => intersect(piece, edge)?.t ?? [])
    // Near a corner of the tile, `intersect` also returns places just before the start or after the end.
    .filter((t) => 0 < t && t < 1);
  const stops = [0, ...cuts, 1].sort((a, b) => a - b);
  return stops.slice(1).map((to, i) => alongEdge(piece, 1 - (defined(stops[i], 'stop') + to) / 2));
}
