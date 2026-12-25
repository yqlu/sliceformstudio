import { assertNever, type GroupId } from '../brand.ts';
import { compose, type Point, translation } from '../geometry/space.ts';
import type { Design, ExactTile, Group, Join, MeasuredGroup, MeasuredTile } from '../model/design.ts';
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

export function changeTiles(
  group: Group,
  change: <T extends MeasuredTile | ExactTile>(tiles: readonly T[]) => readonly T[],
): Group {
  switch (group.kind) {
    case 'measured':
      return { ...group, tiles: change(group.tiles) };
    case 'exact':
      return { ...group, tiles: change(group.tiles) };
    default:
      return assertNever(group);
  }
}

/** Changes all lists of joins that a group has. The planar joins of an exact one follow from its tiles. */
export function changeJoins(group: Group, change: (joins: readonly Join[]) => readonly Join[]): Group {
  const nonPlanarJoins = change(group.nonPlanarJoins);
  switch (group.kind) {
    case 'measured':
      return { ...group, planarJoins: change(group.planarJoins), nonPlanarJoins };
    case 'exact':
      return { ...group, nonPlanarJoins };
    default:
      return assertNever(group);
  }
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
