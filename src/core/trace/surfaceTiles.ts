import { type Affine, compose, invert } from '../geometry/space.ts';
import type { Join } from '../model/design.ts';
import type { DesignIndex, PlacedTile } from '../model/designIndex.ts';
import type { Surface } from '../model/surface.ts';

/** `toGroup` leads to the first group of the surface, whichever one the tile is in. */
export type SurfaceTile = Pick<PlacedTile, 'id' | 'def' | 'toGroup'>;

/** All tiles of a surface. Strip numbers depend on their order. */
export function tilesOn(index: DesignIndex, { groups: [first, ...others] }: Surface): readonly SurfaceTile[] {
  if (others.length === 0) return index.tiles(first);
  const fromCanvas = invert(index.group(first).toCanvas);
  const elsewhere = others.flatMap((group) => {
    const place: Affine<'group', 'group'> = compose(fromCanvas, index.group(group).toCanvas);
    return index.tiles(group).map(({ id, def, toGroup }) => ({ id, def, toGroup: compose(place, toGroup) }));
  });
  return [...index.tiles(first), ...elsewhere];
}

/** All pairs of edges that strips go on across. */
export const partnersOn = (index: DesignIndex, { groups }: Surface): readonly Join[] => [
  ...groups.flatMap((group) => index.joins(group)),
  // Both ends of a link are on the same surface.
  ...new Set(groups.flatMap((group) => index.links(group))),
];
