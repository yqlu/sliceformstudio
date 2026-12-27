import { type EdgeIndex, edgeIndex, type TileId } from '../../core/brand.ts';
import { type Gap, gapsIn } from '../../core/gap/gaps.ts';
import { contains, type Polygon, polygonArea, polygonEdges } from '../../core/geometry/polygon.ts';
import { distanceToSegment, nearestOn, placeLine } from '../../core/geometry/segment.ts';
import { apply, invert, type Point, type Space } from '../../core/geometry/space.ts';
import { distance } from '../../core/geometry/vector.ts';
import type { EdgeRef } from '../../core/model/design.ts';
import { edgeOf } from '../../core/model/designIndex.ts';
import { shapeEdges, shapeVertices } from '../../core/model/shape.ts';
import type { TileShape } from '../../core/model/tile.ts';
import type { Precision } from './precision.ts';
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

/** px on the screen. */
const REACH: Readonly<Record<Precision, Reach>> = {
  fine: { vertex: 9, edge: 10 },
  coarse: { vertex: 20, edge: 16 },
};
/** Of the way from the border of a tile to its middle. The rest is always the tile itself, however small it is. */
const PART_INSIDE: Reach = { vertex: 0.5, edge: 0.4 };
/**
 * Of the same way, around the middle. That is always the tile itself too, also in the waist of a bow tie, where corners are
 * much closer to the middle than elsewhere.
 */
const PART_MIDDLE = 0.3;
/** Of the shortest side of a tile. The rest is always the edge itself. */
const VERTEX_PART = 0.2;

/** In px on the canvas, at this zoom. */
export function reachAt(zoom: number, precision: Precision): Reach {
  const { vertex, edge } = REACH[precision];
  return { vertex: vertex / zoom, edge: edge / zoom };
}

/** From within a tile. */
const reachInside = (shape: TileShape, reach: Reach): Reach => reachAtDepth(sizeOf(shape), reach);

function reachAtDepth({ depth }: TileSize, reach: Reach): Reach {
  return {
    vertex: Math.min(reach.vertex, PART_INSIDE.vertex * depth),
    edge: Math.min(reach.edge, PART_INSIDE.edge * depth),
  };
}

interface TileSize {
  readonly shortestSide: number;
  /** From the border to the middle. Exactly for regular tiles and rhombs, and about so for all others. */
  readonly depth: number;
}
const sizes = new WeakMap<TileShape, TileSize>();

function sizeOf(shape: TileShape): TileSize {
  const size = sizes.get(shape) ?? measure(shapeVertices(shape));
  sizes.set(shape, size);
  return size;
}

function measure<S extends Space>(corners: Polygon<S>): TileSize {
  const sides = polygonEdges(corners).map(([from, to]) => distance(from, to));
  const around = sides.reduce((sum, side) => sum + side, 0);
  return { shortestSide: Math.min(...sides), depth: (2 * polygonArea(corners)) / around };
}

/** The gap under a point, unless a tile lies there. */
export function gapUnder({ index, tiles }: Scene, at: Point<'canvas'>): Gap | null {
  const isOnTile = tiles.some(
    (tile) =>
      distance(tile.middle, at) <= tile.radius &&
      contains(shapeVertices(tile.placed.def.shape), inTile(tile, at)),
  );
  if (isOnTile) return null;
  for (const { id, toCanvas } of index.design.groups.toReversed()) {
    const point = apply(invert(toCanvas), at);
    const gap = gapsIn(index, id).find(({ corners }) => contains(corners, point));
    if (gap) return gap;
  }
  return null;
}

/** From within a gap, as within a tile. So the rest is always the gap itself, however small it is. */
export const reachInGap = ({ corners }: Gap, reach: Reach): Reach => reachAtDepth(measure(corners), reach);

/**
 * The nearest vertex within reach, or else the nearest edge, or else the tile under the point. What lies under
 * another tile can't be hit.
 */
export function targetAt(scene: Scene, at: Point<'canvas'>, reach: Reach): CanvasTarget | null {
  const furthest = Math.max(reach.vertex, reach.edge);
  const near = scene.tiles.filter(({ middle, radius }) => distance(middle, at) <= radius + furthest);
  const under = near.findLastIndex((tile) =>
    contains(shapeVertices(tile.placed.def.shape), inTile(tile, at)),
  );
  const tile = near[under];
  if (!tile) return nearestIn(near, at, reach);
  const { shape } = tile.placed.def;
  const isInMiddle = distance(tile.middle, at) < PART_MIDDLE * sizeOf(shape).depth;
  const nearest = isInMiddle ? null : nearestIn(near.slice(under), at, reachInside(shape, reach));
  return nearest ?? { kind: 'tile', tile: tile.placed.id };
}

/** Whether later tiles hide an edge where it is the nearest to a point. */
export function isCovered({ index, tiles }: Scene, edge: EdgeRef, at: Point<'canvas'>): boolean {
  const place = tiles.findIndex(({ placed }) => placed.id === edge.tile);
  const tile = tiles[place];
  if (!tile) return false;
  const nearest = nearestOn(at, placeLine(tile.toCanvas, edgeOf(index, edge)));
  return tiles.slice(place + 1).some((other) => {
    if (distance(other.middle, nearest) > other.radius) return false;
    const { shape } = other.placed.def;
    const point = inTile(other, nearest);
    // Tiles side by side only touch.
    return (
      contains(shapeVertices(shape), point) &&
      shapeEdges(shape).every((line) => distanceToSegment(point, line) > 1)
    );
  });
}

/** The edge of a single tile that a point is on, or null. */
export function edgeAt(shape: TileShape, point: Point<'tile'>, reach: Reach): EdgeIndex | null {
  const within = contains(shapeVertices(shape), point) ? reachInside(shape, reach) : reach;
  let [found, toEdge]: [number | null, number] = [null, within.edge];
  const lines = shapeEdges(shape);
  for (const [number, line] of lines.entries()) {
    const far = distanceToSegment(point, line);
    if (far < toEdge) [found, toEdge] = [number, far];
  }
  return found === null ? null : edgeIndex(found, lines.length);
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
    const reachOfVertex = VERTEX_PART * sizeOf(def.shape).shortestSide;
    for (const [number, corner] of shapeVertices(def.shape).entries()) {
      const far = distance(corner, point);
      if (far < toVertex && far < reachOfVertex) [toVertex, vertex] = [far, { tile: id, number }];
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
