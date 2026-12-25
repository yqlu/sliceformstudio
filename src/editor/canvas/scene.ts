import { type Affine, apply, type Point } from '../../core/geometry/space.ts';
import { norm } from '../../core/geometry/vector.ts';
import { type Design, EMPTY_DESIGN } from '../../core/model/design.ts';
import { allTiles, type DesignIndex, indexDesign, type PlacedTile } from '../../core/model/designIndex.ts';
import { shapeVertices } from '../../core/model/shape.ts';
import { type Box, boxAround } from '../drawing/box.ts';

/** A tile as it lies on the canvas. */
export interface SceneTile {
  readonly placed: PlacedTile;
  readonly toCanvas: Affine<'tile', 'canvas'>;
  readonly middle: Point<'canvas'>;
  /** No corner is further from the middle. */
  readonly radius: number;
}

/** What lies where on the canvas. */
export interface Scene {
  readonly index: DesignIndex;
  /** In paint order: the last one is on top. */
  readonly tiles: readonly SceneTile[];
}

let last = { design: EMPTY_DESIGN, scene: makeScene(EMPTY_DESIGN) };

/**
 * It takes a few milliseconds to make for the largest designs, so it is kept until the tiles change. Moving the view
 * makes a new design, but the scene stays the same.
 */
export function sceneOf(design: Design): Scene {
  if (last.design.palette !== design.palette || last.design.groups !== design.groups) {
    last = { design, scene: makeScene(design) };
  }
  return last.scene;
}

function makeScene(design: Design): Scene {
  const index = indexDesign(design);
  return {
    index,
    tiles: allTiles(index).map((placed) => {
      const toCanvas = index.toCanvas(placed);
      return {
        placed,
        toCanvas,
        middle: apply(toCanvas, { x: 0, y: 0 }),
        radius: Math.max(...shapeVertices(placed.def.shape).map(norm)),
      };
    }),
  };
}

/** Around all of these tiles. null if there are none. */
export const boundsOf = ({ tiles }: Pick<Scene, 'tiles'>): Box | null =>
  boxAround(
    tiles.flatMap(({ placed, toCanvas }) =>
      shapeVertices(placed.def.shape).map((corner) => apply(toCanvas, corner)),
    ),
  );
