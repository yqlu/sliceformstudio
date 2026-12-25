import type { TileId } from '../brand.ts';
import type { Design, Group } from '../model/design.ts';
import type { StrandSpec } from '../model/tile.ts';
import { moveColors } from './moveColors.ts';

interface StrandOwner {
  readonly id: TileId;
  readonly ownStrands?: readonly StrandSpec[];
}

/**
 * Gives tiles strands of their own, or takes those away for null. Colors go over to the new strands. `palette`
 * can replace the definitions at the same time.
 */
export function replaceStrands(
  design: Design,
  strands: ReadonlyMap<TileId, readonly StrandSpec[] | null>,
  palette: Design['palette'] = design.palette,
): Design {
  const isReplaced = ({ id, ownStrands }: StrandOwner) => {
    const own = strands.get(id);
    return own !== undefined && own !== (ownStrands ?? null);
  };
  // The list stays the same one if nothing in it changes. The canvas then knows that it has nothing to draw again.
  const replaced = <T extends StrandOwner>(tiles: readonly T[]) =>
    !tiles.some(isReplaced)
      ? tiles
      : tiles.map((tile) => {
          if (!isReplaced(tile)) return tile;
          const { ownStrands: _, ...rest } = tile;
          const own = strands.get(tile.id);
          return own ? { ...rest, ownStrands: own } : rest;
        });
  const groups = design.groups.map(
    (group): Group =>
      group.kind === 'exact'
        ? { ...group, tiles: replaced(group.tiles) }
        : { ...group, tiles: replaced(group.tiles) },
  );
  return moveColors(design, { ...design, palette, groups }, new Set(strands.keys()));
}
