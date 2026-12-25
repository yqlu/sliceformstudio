import { edgeIndex } from '../brand.ts';
import { shapeEdges } from '../model/shape.ts';
import type { StrandSpec, TileShape } from '../model/tile.ts';
import { pairRays, rayFrom } from './rays.ts';
import type { EdgeEnd } from './strand.ts';

/**
 * Strands for one placed tile that continue those of its neighbours. `across` has one entry for each edge of
 * the tile: the strand ends on the edge it is joined to, in the order of edgeEnds, or none if it isn't joined.
 *
 * null when the ends can't all be paired up. The tile then stays empty.
 */
export function inferStrands(
  shape: TileShape,
  across: readonly (readonly Pick<EdgeEnd, 'proportion' | 'angle'>[])[],
): readonly StrandSpec[] | null {
  const lines = shapeEdges(shape);
  return pairRays(
    lines.flatMap((line, i) =>
      // The neighbour's edge runs the other way, so its last end is the first one here. A strand that goes
      // straight on makes the same angle with both edges.
      (across[i] ?? [])
        .toReversed()
        .map(({ proportion, angle }) =>
          rayFrom(line, edgeIndex(i, lines.length), Math.PI / 2 - angle, 1 - proportion),
        ),
    ),
  );
}
