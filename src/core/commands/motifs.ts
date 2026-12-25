import { edgeIndex, err, ok, type Result, type TileDefId, type TileId } from '../brand.ts';
import type { Design, Group } from '../model/design.ts';
import { indexDesign, type PlacedTile } from '../model/designIndex.ts';
import { sameData } from '../model/sameData.ts';
import { shapeEdges } from '../model/shape.ts';
import type { Motif } from '../model/tile.ts';
import { generateStrands } from '../pattern/generate.ts';
import { inferStrands } from '../pattern/infer.ts';
import { placeStrands } from '../pattern/place.ts';
import { type EdgeEnd, edgeEnds, type StrandSpec } from '../pattern/strand.ts';
import type { CommandError } from './command.ts';
import { allTiles } from './groups.ts';
import { moveColors } from './moveColors.ts';

/**
 * Every copy gets the strands of the new motif, also those that had strands of their own. A definition that has
 * the motif already isn't touched, and neither are its copies.
 */
export function setMotifs(
  design: Design,
  motifs: readonly { readonly def: TileDefId; readonly motif: Motif }[],
): Result<Design, CommandError> {
  const index = indexDesign(design);
  if (!motifs.every(({ def }) => index.hasDef(def))) return err({ kind: 'notFound' });
  const changed = new Map(
    motifs
      .filter(({ def, motif }) => !sameData(index.def(def).motif, motif))
      .map(({ def, motif }) => [def, motif]),
  );
  if (changed.size === 0) return ok(design);
  const palette = design.palette.map((def) => {
    const motif = changed.get(def.id);
    return motif ? { ...def, motif } : def;
  });
  const copies = allTiles(index).filter(({ def }) => changed.has(def.id));
  return ok(replaceStrands(design, palette, new Map(copies.map(({ id }) => [id, []]))));
}

/**
 * Gives every tile with an inferred motif strands that continue those of its neighbours. Tiles are done in
 * order, and each one sees what the ones before it got.
 */
export function inferMotifs(design: Design): Result<Design, CommandError> {
  const index = indexDesign(design);
  const tiles = allTiles(index).filter(({ def }) => def.motif.kind === 'infer');
  if (tiles.length === 0) return err({ kind: 'nothingToInfer' });
  const inferred = new Map<TileId, readonly StrandSpec[]>();
  for (const { id, def } of tiles) {
    const lines = shapeEdges(def.shape);
    const across = lines.map((_, i) => {
      const partner = index.partner({ tile: id, edge: edgeIndex(i, lines.length) })?.edge;
      return partner ? (endsOn(index.tile(partner.tile), inferred)[partner.edge] ?? []) : [];
    });
    // The legacy app gives up on all remaining tiles if a tile has exactly two ends that can't be paired.
    inferred.set(id, inferStrands(def.shape, across) ?? []);
  }
  return ok(replaceStrands(design, design.palette, inferred));
}

function endsOn(
  { id, tile, def }: PlacedTile,
  inferred: ReadonlyMap<TileId, readonly StrandSpec[]>,
): readonly (readonly EdgeEnd[])[] {
  const own = inferred.get(id) ?? tile.ownStrands;
  const strands = own ? placeStrands(def.shape, own) : generateStrands(def);
  return edgeEnds(strands, shapeEdges(def.shape).length);
}

/** An empty list leaves a tile with the strands of its definition. Colors go over to the new strands. */
function replaceStrands(
  design: Design,
  palette: Design['palette'],
  strands: ReadonlyMap<TileId, readonly StrandSpec[]>,
): Design {
  const replaced = <T extends { readonly id: TileId; readonly ownStrands?: readonly StrandSpec[] }>(
    tile: T,
  ) => {
    const own = strands.get(tile.id);
    if (!own) return tile;
    const { ownStrands: _, ...rest } = tile;
    return own.length > 0 ? { ...rest, ownStrands: own } : rest;
  };
  const groups = design.groups.map(
    (group): Group =>
      group.kind === 'exact'
        ? { ...group, tiles: group.tiles.map(replaced) }
        : { ...group, tiles: group.tiles.map(replaced) },
  );
  return moveColors(design, { ...design, palette, groups }, new Set(strands.keys()));
}
