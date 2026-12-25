import { err, groupId, ok, type Result, type TileId, tileId } from '../brand.ts';
import type { Group, Join, MeasuredGroup, MeasuredTile } from '../model/design.ts';
import { flatPieces } from '../model/flatPieces.ts';
import type { TileShape } from '../model/tile.ts';
import type { Definition, Definitions } from './definitions.ts';
import type { ImportError } from './importError.ts';
import { importJoins } from './joins.ts';
import { toAffine } from './matrix.ts';
import type { LegacyDocument, LegacyPlacement } from './schema.ts';

export interface ImportedTile {
  readonly id: TileId;
  readonly legacy: LegacyPlacement;
  readonly definition: Definition;
}

export interface ImportedGroups {
  readonly groups: readonly Group[];
  readonly links: readonly Join[];
  /** By their numbers in the file, as `group/tile`. */
  readonly tiles: ReadonlyMap<string, ImportedTile>;
}

export function importGroups(
  { polylist }: LegacyDocument,
  { byId }: Definitions,
  newId: () => string,
): Result<ImportedGroups, ImportError> {
  const groups: Group[] = [];
  const links: Join[] = [];
  const imported = new Map<string, ImportedTile>();
  for (const [g, { transform, tiles, joinedEdges }] of polylist.entries()) {
    const placed: { readonly tile: MeasuredTile; readonly shape: TileShape }[] = [];
    for (const [t, legacy] of tiles.entries()) {
      const definition = byId.get(legacy.polygonID);
      if (!definition) return err({ kind: 'missingTileDef' });
      const { def } = definition;
      const id = tileId(newId());
      placed.push({ tile: { id, def: def.id, toGroup: toAffine(legacy.transform) }, shape: def.shape });
      imported.set(`${g}/${t}`, { id, legacy, definition });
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
  return ok({ groups, links, tiles: imported });
}
