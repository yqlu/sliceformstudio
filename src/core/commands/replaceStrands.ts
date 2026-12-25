import type { TileId } from '../brand.ts';
import type { Design, Group } from '../model/design.ts';
import type { StrandSpec } from '../pattern/strand.ts';
import { moveColors } from './moveColors.ts';

/**
 * Gives tiles strands of their own, or takes those away for null. Colors go over to the new strands. `palette`
 * can replace the definitions at the same time.
 */
export function replaceStrands(
  design: Design,
  strands: ReadonlyMap<TileId, readonly StrandSpec[] | null>,
  palette: Design['palette'] = design.palette,
): Design {
  const replaced = <T extends { readonly id: TileId; readonly ownStrands?: readonly StrandSpec[] }>(
    tile: T,
  ) => {
    const own = strands.get(tile.id);
    if (own === undefined) return tile;
    const { ownStrands: _, ...rest } = tile;
    return own ? { ...rest, ownStrands: own } : rest;
  };
  const groups = design.groups.map(
    (group): Group =>
      group.kind === 'exact'
        ? { ...group, tiles: group.tiles.map(replaced) }
        : { ...group, tiles: group.tiles.map(replaced) },
  );
  return moveColors(design, { ...design, palette, groups }, new Set(strands.keys()));
}
