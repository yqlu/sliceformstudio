import { type Degrees, edgeIndex } from '../brand.ts';
import { shapeEdges } from '../model/shape.ts';
import type { TileShape } from '../model/tile.ts';
import { pairRays, rayFrom } from './rays.ts';
import type { StrandSpec } from './strand.ts';

/**
 * Two rays leave every edge at `angle`, on either side of its middle and `2 * offset` of its length apart.
 * Rays that meet become a strand. No strands at all if a ray is left over, as always happens at 90 degrees.
 */
export function hankinStrands(shape: TileShape, angle: Degrees, offset: number): readonly StrandSpec[] {
  const lines = shapeEdges(shape);
  const turn = ((90 - angle) / 180) * Math.PI;
  const proportion = 0.5 + offset;
  const raysAt = (at: number, by: number) =>
    lines.map((line, i) => rayFrom(line, edgeIndex(i, lines.length), by, at));
  return pairRays([...raysAt(1 - proportion, turn), ...raysAt(proportion, -turn)]) ?? [];
}
