import type { GroupId } from '../brand.ts';
import { compose, type Point, translation } from '../geometry/space.ts';
import type { Design, Group, Join, MeasuredGroup } from '../model/design.ts';
import type { DesignIndex, ResolvedJoin } from '../model/designIndex.ts';

/** A group with its positions and joins written out, however the design stores them. */
export function measuredGroup(index: DesignIndex, id: GroupId): MeasuredGroup {
  const joins = index.joins(id);
  const plain = ({ a, b }: ResolvedJoin): Join => ({ a, b });
  return {
    kind: 'measured',
    id,
    toCanvas: index.group(id).toCanvas,
    tiles: index.tiles(id).map(({ tile, toGroup }) => ({
      id: tile.id,
      def: tile.def,
      ...(tile.ownStrands ? { ownStrands: tile.ownStrands } : {}),
      toGroup,
    })),
    planarJoins: joins.filter((join) => join.planar).map(plain),
    nonPlanarJoins: joins.filter((join) => !join.planar).map(plain),
  };
}

export const shifted = (group: Group, by: Point<'canvas'>): Group => ({
  ...group,
  toCanvas: compose(translation<'canvas'>(by.x, by.y), group.toCanvas),
});

/** Puts any number of groups in the place of one. */
export const replaceGroup = (design: Design, id: GroupId, replacement: readonly Group[]): Design => ({
  ...design,
  groups: design.groups.flatMap((group) => (group.id === id ? replacement : [group])),
});
