import { allCropPoints, cropPointPosition } from '../crop/crop.ts';
import { TOLERANCE } from '../geometry/numeric.ts';
import { distance } from '../geometry/vector.ts';
import type { CropPoint, Design } from '../model/design.ts';
import { indexDesign } from '../model/designIndex.ts';

/** Files store crop points as canvas coordinates, so find the tile feature that is there. */
export function importCropPoints(
  saved: readonly { readonly x: number; readonly y: number }[],
  design: Design,
): readonly CropPoint[] {
  if (saved.length === 0) return [];
  const index = indexDesign(design);
  const candidates = allCropPoints(index).map((point) => ({ point, at: cropPointPosition(index, point) }));
  const chosen = new Set<CropPoint>();
  for (const target of saved) {
    let best: CropPoint | null = null;
    let bestDistance: number = TOLERANCE.position;
    for (const { point, at } of candidates) {
      // Neighbouring tiles have a corner in the same place only up to a few 1e-4 px, and cut strands have to
      // be more exact than that. So take the nearest one, and the first if several are equally near.
      const away = distance(at, target);
      if (away < bestDistance) {
        best = point;
        bestDistance = away;
      }
    }
    if (best) chosen.add(best);
  }
  return [...chosen];
}
