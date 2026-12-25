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

/** The joins of an exact group follow from its tiles, so there is nothing to change. */
export function changeJoins(group: Group, change: (joins: readonly Join[]) => readonly Join[]): Group {
  switch (group.kind) {
    case 'measured':
      return { ...group, joins: change(group.joins) };
    case 'exact':
      return group;
    default:
      return assertNever(group);
  }
}
