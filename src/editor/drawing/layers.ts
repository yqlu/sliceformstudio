import { overlap } from '../../core/geometry/overlap.ts';
import type { Polygon } from '../../core/geometry/polygon.ts';
import type { Space } from '../../core/geometry/space.ts';
import { SIDE_BY_SIDE } from '../../core/tolerances.ts';
import { type Box, boxAround } from './box.ts';

/**
 * The layer that each tile is drawn in, from 0 at the bottom. A tile is above all earlier ones that it overlaps, and those
 * in one layer don't overlap. So everything in a layer can be drawn at once, and nearly all designs have only one.
 */
export function layersOf<S extends Space>(outlines: readonly Polygon<S>[]): readonly number[] {
  const below = overlaps(outlines);
  const layers: number[] = [];
  for (const others of below) layers.push(Math.max(-1, ...others.map((other) => layers[other] ?? 0)) + 1);
  return layers;
}

interface Placed<S extends Space> extends Box {
  readonly place: number;
  readonly outline: Polygon<S>;
}

/** For each tile, the earlier ones that it overlaps. */
function overlaps<S extends Space>(outlines: readonly Polygon<S>[]): readonly (readonly number[])[] {
  const found: number[][] = outlines.map(() => []);
  const fromLeft = outlines
    .flatMap((outline, place): readonly Placed<S>[] => {
      const box = boxAround(outline);
      return box ? [{ ...box, place, outline }] : [];
    })
    .sort((a, b) => a.left - b.left);
  let open: readonly Placed<S>[] = [];
  for (const tile of fromLeft) {
    open = open.filter(({ right }) => right > tile.left);
    for (const other of open) {
      if (
        other.bottom <= tile.top ||
        other.top >= tile.bottom ||
        !overlap(tile.outline, other.outline, SIDE_BY_SIDE)
      )
        continue;
      found[Math.max(tile.place, other.place)]?.push(Math.min(tile.place, other.place));
    }
    open = [...open, tile];
  }
  return found;
}
