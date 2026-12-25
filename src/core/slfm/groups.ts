import { err, groupId, ok, type Result, type StrandIndex, type TileId, tileId } from '../brand.ts';
import type { Group, Join, MeasuredGroup, MeasuredTile, StrandRef } from '../model/design.ts';
import { flatPieces } from '../model/flatPieces.ts';
import type { TileShape } from '../model/tile.ts';
import type { Definitions } from './definitions.ts';
import type { ImportError } from './importError.ts';
import { importJoins } from './joins.ts';
import { toAffine } from './matrix.ts';
import { importOwnStrands, newNumbers } from './placedStrands.ts';
import type { LegacyDocument } from './schema.ts';

/** Finds a strand by its numbers in the file: group, tile and strand. null if there is none now. */
export type StrandFinder = (at: readonly [number, number, number]) => StrandRef | null;

export interface ImportedGroups {
  readonly groups: readonly Group[];
  readonly links: readonly Join[];
  readonly findStrand: StrandFinder;
}

export function importGroups(
  { polylist }: LegacyDocument,
  { byId }: Definitions,
  newId: () => string,
): Result<ImportedGroups, ImportError> {
  const groups: Group[] = [];
  const links: Join[] = [];
  const placedAt = new Map<
    string,
    { readonly tile: TileId; readonly newNumber: (old: number) => StrandIndex | null }
  >();
  for (const [g, { transform, tiles, joinedEdges }] of polylist.entries()) {
    const placed: { readonly tile: MeasuredTile; readonly shape: TileShape }[] = [];
    for (const [t, legacy] of tiles.entries()) {
      const definition = byId.get(legacy.polygonID);
      if (!definition) return err({ kind: 'missingTileDef' });
      const { def } = definition;
      const ownStrands = importOwnStrands(legacy, definition);
      if (ownStrands === 'malformed') {
        return err({ kind: 'malformed', path: `polylist.${g}.tiles.${t}.patterns` });
      }
      const tile: MeasuredTile = {
        id: tileId(newId()),
        def: def.id,
        toGroup: toAffine(legacy.transform),
        ...(ownStrands ? { ownStrands } : {}),
      };
      placed.push({ tile, shape: def.shape });
      placedAt.set(`${g}/${t}`, { tile: tile.id, newNumber: newNumbers(legacy, definition, ownStrands) });
    }
    if (placed.length === 0) continue;
    const toCanvas = toAffine<'group', 'canvas'>(transform);
    const connected = importJoins(joinedEdges ?? [], placed, toCanvas);
    if (!connected) return err({ kind: 'malformed', path: `polylist.${g}.joinedEdges` });
    const group: MeasuredGroup = {
      kind: 'measured',
      id: groupId(newId()),
      toCanvas,
      crop: null,
      tiles: placed.map(({ tile }) => tile),
      joins: connected.joins,
    };
    groups.push(...flatPieces(group, connected.joins, connected.links, newId));
    links.push(...connected.links);
  }
  const findStrand: StrandFinder = ([g, t, old]) => {
    const found = placedAt.get(`${g}/${t}`);
    const strand = found?.newNumber(old) ?? null;
    return found && strand !== null ? { tile: found.tile, strand } : null;
  };
  return ok({ groups, links, findStrand });
}
