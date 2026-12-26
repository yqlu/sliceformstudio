import { spotsOfTile } from '../crop/cropSpots.ts';
import { apply, type Point } from '../geometry/space.ts';
import { distance } from '../geometry/vector.ts';
import type { Design } from '../model/design.ts';
import { allTiles, indexDesign } from '../model/designIndex.ts';
import { shapeVertices } from '../model/shape.ts';
import { APART } from '../tolerances.ts';

/**
 * Files store crop points as places on the canvas. If the design was moved after that, they are out of date, so only those
 * count that are at a vertex, the middle of an edge or the middle of a tile. Returns where exactly that is.
 */
export function cropSpotsAt(saved: readonly Point<'canvas'>[], design: Design): readonly Point<'canvas'>[] {
  if (saved.length === 0) return [];
  const index = indexDesign(design);
  const spots = allTiles(index).flatMap((tile) =>
    spotsOfTile(shapeVertices(tile.def.shape).map((vertex) => apply(index.toCanvas(tile), vertex))),
  );
  const chosen = new Set<Point<'canvas'>>();
  for (const target of saved) {
    let [best, toBest]: [Point<'canvas'> | null, number] = [null, APART];
    for (const { at } of spots) {
      // Neighbouring tiles have a corner in the same place only up to a few 1e-4 px, and cut strands have to
      // be more exact than that. So take the nearest one, and the first if several are equally near.
      const away = distance(at, target);
      if (away < toBest) [best, toBest] = [at, away];
    }
    if (best) chosen.add(best);
  }
  return [...chosen];
}
