// Designs with gaps, made by taking tiles out of finished ones.
import { edgeIndex, type TileId } from '../../src/core/brand.ts';
import type { Design, Group } from '../../src/core/model/design.ts';
import { allTiles, type DesignIndex, indexDesign } from '../../src/core/model/designIndex.ts';
import { shapeEdges } from '../../src/core/model/shape.ts';

/** The tiles that are joined on all sides. */
export const enclosedTiles = (index: DesignIndex): readonly TileId[] =>
  allTiles(index).flatMap(({ id, def }) => {
    const { length } = shapeEdges(def.shape);
    const isJoined = (i: number) => index.partner({ tile: id, edge: edgeIndex(i, length) })?.isLink === false;
    return Array.from({ length }, (_, i) => i).every(isJoined) ? [id] : [];
  });

/** No command does that, because nobody can take a tile out of the middle of a group. Without paint. */
export function withoutTiles(design: Design, gone: ReadonlySet<TileId>): Design {
  const groups = design.groups.map((group): Group => {
    if (group.kind === 'exact') return { ...group, tiles: group.tiles.filter(({ id }) => !gone.has(id)) };
    const joins = group.joins.filter(({ a, b }) => !gone.has(a.tile) && !gone.has(b.tile));
    return { ...group, tiles: group.tiles.filter(({ id }) => !gone.has(id)), joins };
  });
  return { ...design, groups, colors: [] };
}

/** Without some of its enclosed tiles, none of which are next to each other. */
export function withGaps(design: Design, count: number): Design {
  const index = indexDesign(design);
  const gone = new Set<TileId>();
  const beside = new Set<TileId>();
  for (const id of enclosedTiles(index)) {
    if (gone.size === count) break;
    if (beside.has(id)) continue;
    gone.add(id);
    for (const { a, b } of index.joins(index.tile(id).group.id)) {
      if (a.tile === id) beside.add(b.tile);
      if (b.tile === id) beside.add(a.tile);
    }
  }
  return withoutTiles(design, gone);
}
