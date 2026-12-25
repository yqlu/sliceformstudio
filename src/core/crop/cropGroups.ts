import { convexHull, polygonAround } from '../geometry/hull.ts';
import { apply, invert, type Point } from '../geometry/space.ts';
import type { Group } from '../model/design.ts';

/** Old files have one crop for the whole canvas. Every group gets it, in its own coordinates, so that all look the same. */
export function cropGroups(
  groups: readonly Group[],
  points: readonly Point<'canvas'>[],
  isOn: boolean,
): readonly Group[] {
  const corners = polygonAround(convexHull(points));
  if (!corners) return groups;
  return groups.map((group) => {
    const toGroup = invert(group.toCanvas);
    return { ...group, crop: { corners: corners.map((corner) => apply(toGroup, corner)), isOn } };
  });
}
