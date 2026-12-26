import type { GroupId } from '../brand.ts';
import { compose, type Point, translation } from '../geometry/space.ts';
import type { Design, Group, MeasuredGroup } from '../model/design.ts';
import type { DesignIndex } from '../model/designIndex.ts';

/**
 * A group with its positions and joins written out, however the design stores them. Only for results that can't be exact:
 * whatever is joined to a measured group is measured too. `exactIfPossible` can bring exact places back.
 */
export const measuredGroup = (index: DesignIndex, id: GroupId): MeasuredGroup => ({
  kind: 'measured',
  id,
  toCanvas: index.group(id).toCanvas,
  crop: index.group(id).crop,
  tiles: index.tiles(id).map(({ tile, toGroup }) => ({
    id: tile.id,
    def: tile.def,
    toGroup,
  })),
  joins: index.joins(id),
});

export const shifted = (group: Group, by: Point<'canvas'>): Group => ({
  ...group,
  toCanvas: compose(translation<'canvas'>(by.x, by.y), group.toCanvas),
});

/** Puts any number of groups in the place of one. */
export const replaceGroup = (design: Design, id: GroupId, replacement: readonly Group[]): Design => ({
  ...design,
  groups: design.groups.flatMap((group) => (group.id === id ? replacement : [group])),
});
