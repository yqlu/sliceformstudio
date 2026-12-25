import { polygonAround } from '../geometry/hull.ts';
import type { Polygon } from '../geometry/polygon.ts';
import { type Affine, apply, type Point } from '../geometry/space.ts';
import { distance } from '../geometry/vector.ts';
import type { Crop } from '../model/design.ts';
import { APART } from '../tolerances.ts';
import { spotsOfTile } from './cropSpots.ts';

/** The vertices of a tile before and after its group was changed, in the same order. */
export interface MovedTile {
  readonly before: Polygon<'group'>;
  readonly after: Polygon<'group'>;
}

/**
 * The crop of a group whose tiles have other coordinates now, although they are hardly somewhere else. Corners at a spot of a tile
 * go where that spot goes, or strands would be cut beside their crossings. `others` moves the rest.
 */
export function movedCrop(
  crop: Crop | null,
  tiles: readonly MovedTile[],
  others: Affine<'group', 'group'>,
): Crop | null {
  if (!crop) return null;
  const spots = tiles.flatMap(({ before, after }) => {
    const goals = spotsOfTile(after);
    return spotsOfTile(before).flatMap(({ at }, i) => (goals[i] ? [{ at, to: goals[i].at }] : []));
  });
  const moved = crop.corners.map((corner) => {
    let [to, nearest]: [Point<'group'> | null, number] = [null, APART];
    for (const spot of spots) {
      const away = distance(spot.at, corner);
      if (away < nearest) [to, nearest] = [spot.to, away];
    }
    return to ?? apply(others, corner);
  });
  // Corners that were nearly on a line can be on it now.
  const corners = polygonAround(moved);
  return corners && { ...crop, corners };
}
