import { defined, type GroupId } from '../brand.ts';

/**
 * Groups that links connect, directly or not. Strips run through all of it, so they are traced, woven and painted together.
 * Most surfaces are a single group.
 */
export interface Surface {
  /**
   * In the order of the links and not in that of the design, because a click brings a group to the front and mustn't swap
   * over and under. The first one names the surface, and places on it are in the coordinates of that group.
   */
  readonly groups: readonly [GroupId, ...GroupId[]];
}

/** In paint order, by the group of each that is in front. */
export function surfacesOf(
  groups: readonly GroupId[],
  links: readonly (readonly [GroupId, GroupId])[],
): readonly Surface[] {
  const connected = new Map(groups.map((id): [GroupId, [GroupId, ...GroupId[]]] => [id, [id]]));
  const those = (id: GroupId) => defined(connected.get(id), 'group');
  for (const [a, b] of links) {
    const [stays, comes] = [those(a), those(b)];
    if (stays === comes) continue;
    stays.push(...comes);
    for (const id of comes) connected.set(id, stays);
  }
  const fromFront = new Set(groups.toReversed().map(those));
  return [...fromFront].reverse().map((all) => ({ groups: all }));
}
