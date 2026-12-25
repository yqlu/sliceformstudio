import { type GroupId, groupId, type TileId } from '../brand.ts';
import type { Group, Join } from './design.ts';
import { changeJoins, changeTiles } from './group.ts';

/**
 * The parts of a group that only links hold together, as groups of their own. In old files, linking two groups made one of
 * them. `joins` are those of the group, and `links` all that have an edge in it. The first part keeps the id.
 */
export function flatPieces(
  group: Group,
  joins: readonly Join[],
  links: readonly Join[],
  newId: () => string,
): readonly Group[] {
  const pieceOf = piecesByTile(
    group.tiles.map(({ id }) => id),
    joins,
  );
  // Tiles that nothing connects, not even a link, have missed a join. They stay, because the editor can still offer it.
  if (links.every(({ a, b }) => pieceOf.get(a.tile) === pieceOf.get(b.tile))) return [group];
  return [...new Set(pieceOf.values())].map((piece, i): Group => {
    const isIn = (tile: TileId) => pieceOf.get(tile) === piece;
    const part = changeJoins(
      changeTiles(group, (tiles) => tiles.filter(({ id }) => isIn(id))),
      (all) => all.filter(({ a }) => isIn(a.tile)),
    );
    const id: GroupId = i === 0 ? group.id : groupId(newId());
    return { ...part, id };
  });
}

/** For each tile, the set of those that joins connect it to, with itself. */
function piecesByTile(
  tiles: readonly TileId[],
  joins: readonly Join[],
): ReadonlyMap<TileId, ReadonlySet<TileId>> {
  const pieces = new Map(tiles.map((id) => [id, new Set([id])]));
  for (const { a, b } of joins) {
    const [one, other] = [pieces.get(a.tile), pieces.get(b.tile)];
    if (!one || !other || one === other) continue;
    for (const id of other) {
      one.add(id);
      pieces.set(id, one);
    }
  }
  return pieces;
}
