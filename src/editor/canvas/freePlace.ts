import type { Point } from '../../core/geometry/space.ts';
import { distance } from '../../core/geometry/vector.ts';
import type { Scene, SceneTile } from './scene.ts';

/** px on the canvas, where a normal edge has 50. Between a new tile and the others, and from one try to the next. */
const GAP = 10;
const STEP = 15;

/** The place nearest to `around` where a tile of this radius doesn't touch any other, going by the circles around them. */
export function freePlace({ tiles }: Scene, around: Point<'canvas'>, radius: number): Point<'canvas'> {
  const isInTheWay = (tile: SceneTile, at: Point<'canvas'>) =>
    distance(tile.middle, at) < tile.radius + radius + GAP;
  // Mostly the same tile is in the way of the next try too.
  let inTheWay: SceneTile | undefined;
  for (let ring = 0; ; ring++) {
    const tries = Math.max(1, Math.ceil(2 * Math.PI * ring));
    for (let i = 0; i < tries; i++) {
      const angle = (2 * Math.PI * i) / tries;
      const at = {
        x: around.x + ring * STEP * Math.cos(angle),
        y: around.y + ring * STEP * Math.sin(angle),
      };
      if (inTheWay && isInTheWay(inTheWay, at)) continue;
      inTheWay = tiles.find((tile) => isInTheWay(tile, at));
      if (!inTheWay) return at;
    }
  }
}
