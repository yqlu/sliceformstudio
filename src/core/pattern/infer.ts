import { edgeIndex } from '../brand.ts';
import { shapeEdges } from '../model/shape.ts';
import type { TileShape } from '../model/tile.ts';
import { pairRays, rayFrom } from './rays.ts';
import type { EdgeEnd, StrandSpec } from './strand.ts';

/**
 * Strands for one placed tile that continue those of its neighbours. `across` has one entry for each edge of
 * the tile: the strand ends on the edge it is joined to, in the order of edgeEnds, or none if it isn't joined.
 *
 * null when the ends can't all be paired up. The tile then stays empty.
 *
 * Rays copy the neighbour's proportion and angle as they are, without mirroring them, like the legacy app
 * does. That is only right for strands that are symmetric about the middle of the edge. Others kink there, or
 * miss their neighbour.
 */
export function inferStrands(
  shape: TileShape,
  across: readonly (readonly Pick<EdgeEnd, 'proportion' | 'angle'>[])[],
): readonly StrandSpec[] | null {
  const lines = shapeEdges(shape);
  return pairRays(
    lines.flatMap((line, i) =>
      (across[i] ?? []).map(({ proportion, angle }) =>
        rayFrom(line, edgeIndex(i, lines.length), angle - Math.PI / 2, proportion),
      ),
    ),
  );
}
