import type { Design } from '../../../core/model/design.ts';
import type { BrokenTiles } from '../../../core/optimize/adjust.ts';
import { boundsOf, type SceneTile, sceneOf } from '../scene.ts';
import { currentViewport } from '../Viewport.ts';

/** Where a run has broken something on the canvas. */
export const tilesOf = (design: Design, { emptied, leaving }: BrokenTiles): readonly SceneTile[] =>
  sceneOf(design).tiles.filter(
    ({ placed }) => emptied.includes(placed.id) || leaving.includes(placed.def.id),
  );

/** Brings all of them into view. */
export function showTiles(tiles: readonly SceneTile[]): void {
  const box = boundsOf({ tiles });
  if (box) currentViewport()?.fitTo(box);
}
