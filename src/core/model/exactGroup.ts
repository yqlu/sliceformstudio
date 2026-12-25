import { defined, type EdgeIndex, edgeIndex, type TileId } from '../brand.ts';
import { ringOf } from '../exact/cyclotomicRing.ts';
import { type RingSize, type RingVector, rotationStep } from '../exact/ring.ts';
import { EDGE_UNIT } from '../geometry/numeric.ts';
import { type Affine, apply, type Point, rotation } from '../geometry/space.ts';
import { subtract } from '../geometry/vector.ts';
import type { EdgeRef, ExactTile, Join } from './design.ts';
import { firstHeading, type KnownShape, outlineOf } from './exactShape.ts';
import { shapeVertices } from './shape.ts';

/** Where a tile of an exact group is. */
export type ExactPlace = Pick<ExactTile, 'rotation' | 'vertex0'>;

/** Tiles that share an edge have it in opposite directions. */
export interface ExactEdge {
  readonly from: RingVector;
  readonly to: RingVector;
  /** In steps of 180°/Q. */
  readonly heading: number;
}

export function exactEdges(place: ExactPlace, shape: KnownShape, size: RingSize): readonly ExactEdge[] {
  const ring = ringOf(size.order);
  const { vertices, headings } = outlineOf(shape, size, place.rotation);
  const corners = vertices.map((vertex) => ring.add(place.vertex0, vertex));
  return corners.map((from, i) => ({
    from,
    to: defined(corners[(i + 1) % corners.length], 'vertex'),
    heading: defined(headings[i], 'heading'),
  }));
}

/** Where a tile has to be for its edge to lie against another one. The edges must have the same length. */
export function placeAgainst(
  { to, heading }: ExactEdge,
  shape: KnownShape,
  edge: EdgeIndex,
  size: RingSize,
): ExactPlace {
  const ring = ringOf(size.order);
  const turned = heading + size.order - defined(outlineOf(shape, size).headings[edge], 'heading');
  const step = rotationStep(turned, size.order);
  const { vertices } = outlineOf(shape, size, step);
  return { rotation: step, vertex0: ring.subtract(to, defined(vertices[edge], 'vertex')) };
}

/** An exact place in px. */
export function pointInGroup(vector: RingVector, { order, denominator }: RingSize): Point<'group'> {
  const { x, y } = ringOf(order).value(vector);
  return { x: (x * EDGE_UNIT) / denominator, y: (y * EDGE_UNIT) / denominator };
}

export function toGroupOf(place: ExactPlace, shape: KnownShape, size: RingSize): Affine<'tile', 'group'> {
  const turn = rotation<'tile', 'group'>((Math.PI * place.rotation) / size.order - firstHeading(shape));
  const corner = apply(turn, defined(shapeVertices(shape)[0], 'vertex'));
  const { x, y } = subtract(pointInGroup(place.vertex0, size), corner);
  return { ...turn, e: x, f: y };
}

export interface MatchedEdges {
  /** By tile and then by edge. */
  readonly joins: readonly Join[];
  /** Edges that run from the same place to the same place as one before them. */
  readonly stacked: readonly EdgeRef[];
}

/** Finds the edges that are in the same place, without comparing all pairs. */
export function matchEdges(
  tiles: readonly { readonly id: TileId; readonly edges: readonly ExactEdge[] }[],
): MatchedEdges {
  const byPlace = new Map<string, EdgeRef>();
  const joins: Join[] = [];
  const stacked: EdgeRef[] = [];
  for (const { id, edges } of tiles) {
    // Every corner belongs to two edges.
    const names = edges.map(({ from }) => from.join());
    for (const [i, from] of names.entries()) {
      const to = defined(names[(i + 1) % names.length], 'vertex');
      const edge = { tile: id, edge: edgeIndex(i, edges.length) };
      const key = `${from} ${to}`;
      if (byPlace.has(key)) {
        stacked.push(edge);
        continue;
      }
      byPlace.set(key, edge);
      const partner = byPlace.get(`${to} ${from}`);
      if (partner) joins.push({ a: partner, b: edge });
    }
  }
  return { joins, stacked };
}
