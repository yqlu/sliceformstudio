import { convexHull, polygonAround } from '../geometry/hull.ts';
import { apply, invert, type Point } from '../geometry/space.ts';
import type { Group } from '../model/design.ts';

/** Old files have one crop for the whole canvas. Every group gets it, in its own coordinates, so that all look the same. */
export function cropGroups(
  groups: readonly Group[],
  points: readonly Point<'canvas'>[],
  isOn: boolean,
): readonly Group[] {
  const hull = convexHull(points);
  return groups.map((group) => {
    const toGroup = invert(group.toCanvas);
    // A damaged file can have a matrix that mirrors, and then the corners would go round the other way.
    const corners = polygonAround(hull.map((corner) => apply(toGroup, corner)));
    return corners ? { ...group, crop: { corners, isOn } } : group;
  });
}
