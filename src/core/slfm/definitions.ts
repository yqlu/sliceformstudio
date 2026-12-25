import { err, ok, type Result, radians, tileDefId } from '../brand.ts';
import type { TileDef, TileShape } from '../model/tile.ts';
import type { Strand } from '../pattern/strand.ts';
import type { ImportError } from './importError.ts';
import { toAffine } from './matrix.ts';
import { importMotif } from './motif.ts';
import type { LegacyDocument, LegacyTile, LegacyTileId } from './schema.ts';
import { edgesExist, importStrands, isFullTile } from './strands.ts';

export interface Definition {
  readonly def: TileDef;
  /** Its strands exactly as the file has them. */
  readonly stored: readonly Strand[];
}

export interface Definitions {
  readonly all: readonly Definition[];
  /** The first of several with one id counts, as in the legacy app. */
  readonly byId: ReadonlyMap<LegacyTileId, Definition>;
}

/**
 * The palette, and after it the definitions that it lacks. Version 0.2 let people delete one that was still in use, but
 * its placed tiles have their own copy.
 */
export function importDefinitions(
  { palette, polylist }: LegacyDocument,
  newId: () => string,
): Result<Definitions, ImportError> {
  const sources = palette.map((tile, i) => ({ tile, turn: turnOf(tile), path: `palette.${i}` }));
  const known = new Set(palette.map(({ polygonID }) => polygonID));
  for (const [g, { tiles }] of polylist.entries()) {
    for (const [t, tile] of tiles.entries()) {
      if (known.has(tile.polygonID) || !isFullTile(tile)) continue;
      known.add(tile.polygonID);
      sources.push({ tile, turn: 0, path: `polylist.${g}.tiles.${t}` });
    }
  }
  const all: Definition[] = [];
  const byId = new Map<LegacyTileId, Definition>();
  for (const { tile, turn, path } of sources) {
    if (!edgesExist(tile)) return err({ kind: 'malformed', path: `${path}.patterns` });
    const definition = importDefinition(tile, turn, newId);
    all.push(definition);
    if (!byId.has(tile.polygonID)) byId.set(tile.polygonID, definition);
  }
  return ok({ all, byId });
}

function importDefinition(tile: LegacyTile, turn: number, newId: () => string): Definition {
  const shape: TileShape = { kind: 'measured', vertices: tile.vertices.map(({ x, y }) => ({ x, y })) };
  const def: TileDef = {
    id: tileDefId(newId()),
    shape,
    motif: importMotif(tile, shape),
    ...(turn === 0 ? {} : { turn: radians(turn) }),
  };
  return { def, stored: importStrands(tile.patterns, shape) };
}

/** Tiles in the palette are turned about their centre, and nothing else. */
function turnOf({ transform }: LegacyTile): number {
  if (!transform) return 0;
  const { a, b } = toAffine<'tile', 'group'>(transform);
  return Math.atan2(b, a);
}
