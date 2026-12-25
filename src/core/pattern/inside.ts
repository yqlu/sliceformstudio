import { contains } from '../geometry/polygon.ts';
import { shapeVertices } from '../model/shape.ts';
import type { TileShape } from '../model/tile.ts';
import type { Strand } from './strand.ts';

/**
 * Whether every corner is within the tile, which a motif needs before it can be used. Only corners are
 * checked: on a concave tile, a strand can still leave the tile between two of them.
 */
export function cornersInside(shape: TileShape, strands: readonly Strand[]): boolean {
  const outline = shapeVertices(shape);
  return strands.every(({ vertices }) => vertices.slice(1, -1).every((corner) => contains(outline, corner)));
}
