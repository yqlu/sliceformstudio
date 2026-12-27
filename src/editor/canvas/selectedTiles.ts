import { defined, type TileId } from '../../core/brand.ts';
import type { DesignIndex, PlacedTile } from '../../core/model/designIndex.ts';
import { NOTHING, type Selection } from '../store/mode.ts';

export type SelectedGroup = Extract<Selection, { kind: 'group' }>;

/** The selected tiles of a group. If it has only one, that is always the one. */
export function selectedTiles(
  index: DesignIndex,
  { group, tiles = [] }: SelectedGroup,
): readonly PlacedTile[] {
  const all = index.tiles(group);
  return all.length === 1 ? all : tiles.map((tile) => index.tile(tile));
}

/** The definition that all of them share. undefined if they don't, or if there are none. */
export const sharedDef = (tiles: readonly PlacedTile[]): PlacedTile['def'] | undefined => {
  const [first, ...others] = tiles;
  return first && others.every(({ def }) => def.id === first.def.id) ? first.def : undefined;
};

/** What is selected after a click on one more tile. Another click on the same one lets go of it. */
export function withTile(selection: SelectedGroup, tile: TileId): SelectedGroup {
  const { tiles: before = [], isSeveral = false } = selection;
  const others = before.filter((other) => other !== tile);
  const tiles = others.length < before.length ? others : [...before, tile];
  return { ...selection, tiles, isSeveral: isSeveral && tiles.length > 0 };
}

/** Once these tiles are off their group: what they are now, if that is one piece. */
export function afterDetaching(index: DesignIndex, tiles: readonly TileId[]): Selection {
  const pieces = new Set(tiles.map((tile) => index.tile(tile).group.id));
  if (pieces.size !== 1) return NOTHING;
  return { kind: 'group', group: defined([...pieces][0], 'piece'), tiles: tiles.length === 1 ? tiles : [] };
}
