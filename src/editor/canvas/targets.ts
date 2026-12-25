import { type EdgeIndex, edgeIndex, type GroupId, type TileId } from '../../core/brand.ts';
import { contains } from '../../core/geometry/polygon.ts';
import { distanceToSegment } from '../../core/geometry/segment.ts';
import { apply, invert, type Point } from '../../core/geometry/space.ts';
import { distance } from '../../core/geometry/vector.ts';
import type { EdgeRef } from '../../core/model/design.ts';
import { shapeEdges, shapeVertices } from '../../core/model/shape.ts';
import type { Scene, SceneTile } from './scene.ts';

/** What someone points at. */
export type CanvasTarget =
  | { readonly kind: 'vertex'; readonly tile: TileId; readonly vertex: number }
  | { readonly kind: 'edge'; readonly edge: EdgeRef }
  | { readonly kind: 'tile'; readonly tile: TileId };

/** How far from a vertex or an edge a point may be to hit it. */
export interface Reach {
  readonly vertex: number;
  readonly edge: number;
}

/** px on the screen. A finger covers what it points at, so it gets more. */
const REACH = {
  fine: { vertex: 8, edge: 6 },
  coarse: { vertex: 20, edge: 16 },
} as const satisfies Record<string, Reach>;

/**
 * px on the canvas, where a normal edge has 50. Within a tile, a vertex or an edge never takes more than this,
 * so that its middle can be hit too, however small it is on the screen. From outside there is no such limit.
 */
const INSIDE: Reach = { vertex: 9, edge: 6 };

/** In px on the canvas, at this zoom. */
export function reachAt(zoom: number, pointer: keyof typeof REACH): Reach {
  const { vertex, edge } = REACH[pointer];
  return { vertex: vertex / zoom, edge: edge / zoom };
}

const nearer = (a: Reach, b: Reach): Reach => ({
  vertex: Math.min(a.vertex, b.vertex),
  edge: Math.min(a.edge, b.edge),
});

/**
 * The nearest vertex within reach, or else the nearest edge, or else the tile under the point. What lies under
 * another tile can't be hit. `besides` is a group to look through, because it is being moved.
 */
export function targetAt(
  scene: Scene,
  at: Point<'canvas'>,
  reach: Reach,
  besides?: GroupId,
): CanvasTarget | null {
  const furthest = Math.max(reach.vertex, reach.edge);
  const near = scene.tiles.filter(
    ({ placed, middle, radius }) => placed.group.id !== besides && distance(middle, at) <= radius + furthest,
  );
  const under = near.findLastIndex((tile) =>
    contains(shapeVertices(tile.placed.def.shape), inTile(tile, at)),
  );
  const tile = near[under];
  if (!tile) return nearestIn(near, at, reach);
  return nearestIn(near.slice(under), at, nearer(reach, INSIDE)) ?? { kind: 'tile', tile: tile.placed.id };
}

/** The matrices of tiles only turn and move, so distances are the same in every frame. */
const inTile = ({ toCanvas }: SceneTile, at: Point<'canvas'>): Point<'tile'> => apply(invert(toCanvas), at);

function nearestIn(tiles: readonly SceneTile[], at: Point<'canvas'>, reach: Reach): CanvasTarget | null {
  let vertex: { readonly tile: TileId; readonly number: number } | null = null;
  let edge: { readonly tile: TileId; readonly number: EdgeIndex } | null = null;
  let [toVertex, toEdge] = [reach.vertex, reach.edge];
  // From the top, so that of two in the same place, the one that can be seen is found.
  for (const tile of tiles.toReversed()) {
    const { id, def } = tile.placed;
    const point = inTile(tile, at);
    for (const [number, corner] of shapeVertices(def.shape).entries()) {
      const far = distance(corner, point);
      if (far < toVertex) [toVertex, vertex] = [far, { tile: id, number }];
    }
    const lines = shapeEdges(def.shape);
    for (const [number, line] of lines.entries()) {
      const far = distanceToSegment(point, line);
      if (far < toEdge) [toEdge, edge] = [far, { tile: id, number: edgeIndex(number, lines.length) }];
    }
  }
  if (vertex) return { kind: 'vertex', tile: vertex.tile, vertex: vertex.number };
  return edge && { kind: 'edge', edge: { tile: edge.tile, edge: edge.number } };
}

export const tileOf = (target: CanvasTarget): TileId =>
  target.kind === 'edge' ? target.edge.tile : target.tile;
