import { edgeIndex, err, ok, type Result, type TileId } from '../brand.ts';
import type { Design } from '../model/design.ts';
import { allTiles, type DesignIndex, indexDesign, type PlacedTile } from '../model/designIndex.ts';
import { shapeEdges } from '../model/shape.ts';
import type { StrandSpec } from '../model/tile.ts';
import { generateStrands } from '../pattern/generate.ts';
import { inferStrands } from '../pattern/infer.ts';
import { placeStrands } from '../pattern/place.ts';
import { type EdgeEnd, edgeEnds } from '../pattern/strand.ts';
import type { CommandError } from './command.ts';
import { replaceStrands } from './replaceStrands.ts';

type OwnStrands = ReadonlyMap<TileId, readonly StrandSpec[]>;

/** Gives every tile with an inferred motif strands that continue those of its neighbours. */
export function inferMotifs(design: Design): Result<Design, CommandError> {
  const tiles = allTiles(indexDesign(design)).filter(({ def }) => def.motif.kind === 'infer');
  return tiles.length === 0 ? err({ kind: 'nothingToInfer' }) : ok(inferTiles(design, tiles));
}

/** Does the tiles again that were inferred before and are joined to one of the `changed` ones. */
export function inferAgain(design: Design, changed: ReadonlySet<TileId>): Design {
  if (!design.palette.some(({ motif }) => motif.kind === 'infer')) return design;
  const index = indexDesign(design);
  const affected = allTiles(index).filter(
    ({ id, tile, def }) =>
      def.motif.kind === 'infer' &&
      tile.ownStrands !== undefined &&
      shapeEdges(def.shape).some((_, i, { length }) => {
        const partner = index.partner({ tile: id, edge: edgeIndex(i, length) })?.edge;
        return partner !== undefined && changed.has(partner.tile);
      }),
  );
  return affected.length === 0 ? design : inferTiles(design, affected);
}

/**
 * Tiles are done in order, and each one sees what the ones before it got. One whose strands can't be paired up
 * stays empty.
 */
function inferTiles(design: Design, tiles: readonly PlacedTile[]): Design {
  const index = indexDesign(design);
  const inferred = new Map<TileId, readonly StrandSpec[]>();
  for (const tile of tiles) {
    inferred.set(tile.id, inferStrands(tile.def.shape, endsAcross(index, tile, inferred)) ?? []);
  }
  return replaceStrands(design, inferred);
}

/**
 * Tiles that inferring left empty because the strands that end at them can't be paired up. A tile is also empty
 * if no strands ended at it, but there is nothing wrong with that. If it was joined to other tiles since, it
 * only has to be inferred again.
 */
export function unpairedTiles(design: Design): readonly TileId[] {
  const index = indexDesign(design);
  return allTiles(index)
    .filter(({ tile, def }) => def.motif.kind === 'infer' && tile.ownStrands?.length === 0)
    .filter((tile) => inferStrands(tile.def.shape, endsAcross(index, tile)) === null)
    .map(({ id }) => id);
}

/** For each edge of a tile, the strand ends on the edge it is joined to. */
function endsAcross(
  index: DesignIndex,
  { id, def }: PlacedTile,
  inferred: OwnStrands = new Map(),
): readonly (readonly EdgeEnd[])[] {
  return shapeEdges(def.shape).map((_, i, { length }) => {
    const partner = index.partner({ tile: id, edge: edgeIndex(i, length) })?.edge;
    return partner ? (endsOn(index.tile(partner.tile), inferred)[partner.edge] ?? []) : [];
  });
}

function endsOn({ id, tile, def }: PlacedTile, inferred: OwnStrands): readonly (readonly EdgeEnd[])[] {
  const own = inferred.get(id) ?? tile.ownStrands;
  const strands = own ? placeStrands(def.shape, own) : generateStrands(def);
  return edgeEnds(strands, shapeEdges(def.shape).length);
}
