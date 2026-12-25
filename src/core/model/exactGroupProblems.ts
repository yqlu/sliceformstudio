import type { TileDefId } from '../brand.ts';
import { ringOf } from '../exact/cyclotomicRing.ts';
import { fitsInto, ringSize } from '../exact/ring.ts';
import type { ExactGroup, Join } from './design.ts';
import { exactEdges, matchEdges } from './exactGroup.ts';
import { isKnown, isPolygon, sizeOfShape } from './exactShape.ts';
import type { TileDef } from './tile.ts';

/** What is wrong with the positions in an exact group, and which joins follow from them if nothing is. */
export function exactGroupProblems(
  { id, ring, tiles }: ExactGroup,
  defs: ReadonlyMap<TileDefId, TileDef>,
): { readonly problems: readonly string[]; readonly joins: readonly Join[] } {
  const size = ringSize(ring.order, ring.denominator);
  if (!size) return { problems: [`Group ${id} has an impossible ring`], joins: [] };

  const problems: string[] = [];
  const placed = tiles.flatMap((tile) => {
    const shape = defs.get(tile.def)?.shape;
    // A missing definition or an impossible shape is reported elsewhere.
    if (!shape || (isKnown(shape) && !isPolygon(shape))) return [];
    if (!isKnown(shape)) {
      problems.push(`Tile ${tile.id} is in an exact group but has a measured shape`);
      return [];
    }
    const own = sizeOfShape(shape);
    if (!own || !fitsInto(own, size)) {
      problems.push(`The ring of group ${id} doesn't contain the shape of tile ${tile.id}`);
      return [];
    }
    const isTurn = Number.isInteger(tile.rotation) && tile.rotation >= 0 && tile.rotation < 2 * size.order;
    if (!isTurn || !ringOf(size.order).isVector(tile.vertex0)) {
      problems.push(`Tile ${tile.id} has an impossible position`);
      return [];
    }
    return [{ id: tile.id, edges: exactEdges(tile, shape, size) }];
  });
  const { joins, stacked } = matchEdges(placed);
  for (const { tile, edge } of stacked) {
    problems.push(`Edge ${edge} of tile ${tile} runs along another one, so it isn't clear which is joined`);
  }
  return { problems, joins };
}
