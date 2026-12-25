import { assertNever } from '../brand.ts';
import type { ExactTile, Group, Join, MeasuredTile } from './design.ts';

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
