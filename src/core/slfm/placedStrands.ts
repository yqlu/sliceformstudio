import { err, ok, type Result, strandIndex, type TileId } from '../brand.ts';
import type { Design, StrandRef } from '../model/design.ts';
import { indexDesign } from '../model/designIndex.ts';
import { shapeVertices } from '../model/shape.ts';
import { isDrawn } from '../model/tile.ts';
import { matchStrands, type Strand } from '../pattern/strand.ts';
import { strandsIn } from '../pattern/strandsIn.ts';
import type { ImportedTile } from './groups.ts';
import type { ImportError } from './importError.ts';
import { edgesExist, importStrands, isFullTile } from './strands.ts';

type ImportedTiles = ReadonlyMap<string, ImportedTile>;

/** Only version 0.2 files store strands per placed tile. They matter when they differ from the definition's. */
export function importPlacedStrands(
  tiles: ImportedTiles,
): Result<ReadonlyMap<TileId, readonly Strand[]>, ImportError> {
  const placed = new Map<TileId, readonly Strand[]>();
  for (const [name, { id, legacy, definition }] of tiles) {
    if (!isFullTile(legacy)) continue;
    const { def, stored } = definition;
    if (!edgesExist(legacy) || legacy.vertices.length !== shapeVertices(def.shape).length) {
      const [group, tile] = name.split('/');
      return err({ kind: 'malformed', path: `polylist.${group}.tiles.${tile}.patterns` });
    }
    const own = importStrands(legacy.patterns, def.shape);
    const isSame = own.length === stored.length && matchStrands(own, stored).every((match) => match !== null);
    if (!(isSame && isDrawn(def) && def.motif.kind !== 'none')) placed.set(id, own);
  }
  return ok(placed);
}

/** Finds a strand by its numbers in the file: group, tile and strand. null if there is none now. */
export type StrandFinder = (at: readonly [number, number, number]) => StrandRef | null;

/** Motifs list their strands in another order than files. Only looks for them when it is asked, which few files need. */
export function strandFinder(tiles: ImportedTiles, design: Design): StrandFinder {
  const numbers = new Map<TileId, ReturnType<typeof matchStrands>>();
  return ([g, t, old]) => {
    const tile = tiles.get(`${g}/${t}`);
    if (!tile) return null;
    const { id } = tile;
    const known = numbers.get(id) ?? newNumbers(tile, strandsIn(indexDesign(design)).of(id).strands);
    numbers.set(id, known);
    const strand = known[old] ?? null;
    return strand === null ? null : { tile: id, strand };
  };
}

function newNumbers(
  { legacy, definition: { def, stored } }: ImportedTile,
  now: readonly Strand[],
): ReturnType<typeof matchStrands> {
  // Version 0.3 forgot what inferring gave, and that was in the same order.
  if (!isDrawn(def) && !legacy.patterns) return now.map((_, i) => strandIndex(i));
  return matchStrands(legacy.patterns ? importStrands(legacy.patterns, def.shape) : stored, now);
}
