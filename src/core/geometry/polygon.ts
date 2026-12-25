import { defined } from '../brand.ts';
import type { Point, Space } from './space.ts';
import { cross, type Line } from './vector.ts';

export type Polygon<S extends Space> = readonly Point<S>[];

/** Edge i runs from vertex i to vertex i + 1. */
export function polygonEdges<S extends Space>(vertices: Polygon<S>): readonly Line<S>[] {
  return vertices.map((vertex, i) => [vertex, defined(vertices[(i + 1) % vertices.length], 'vertex')]);
}

/** Even-odd rule. Points exactly on the boundary may go either way. */
export function contains<S extends Space>(vertices: Polygon<S>, p: Point<S>): boolean {
  let inside = false;
  for (const [previous, vertex] of polygonEdges(vertices)) {
    const spansHeight = vertex.y > p.y !== previous.y > p.y;
    if (
      spansHeight &&
      p.x < ((previous.x - vertex.x) * (p.y - vertex.y)) / (previous.y - vertex.y) + vertex.x
    ) {
      inside = !inside;
    }
  }
  return inside;
}

/** Positive if the vertices go round from x towards y, and negative the other way round. */
export const signedArea = <S extends Space>(vertices: Polygon<S>): number =>
  polygonEdges(vertices).reduce((sum, [from, to]) => sum + cross(from, to), 0) / 2;

/** By the non-zero rule, as outlines are drawn: a hole goes round the other way than the polygon that it is in. */
export const isFilled = <S extends Space>(outline: readonly Polygon<S>[], p: Point<S>): boolean =>
  outline.reduce((sum, part) => (contains(part, p) ? sum + Math.sign(signedArea(part)) : sum), 0) !== 0;

/** The mean of the vertices, which is not the area centroid. */
export function vertexMean<S extends Space>(vertices: Polygon<S>): Point<S> {
  const sum = vertices.reduce((total, v) => ({ x: total.x + v.x, y: total.y + v.y }), { x: 0, y: 0 });
  return { x: sum.x / vertices.length, y: sum.y / vertices.length };
}

export const polygonArea = <S extends Space>(vertices: Polygon<S>): number => Math.abs(signedArea(vertices));
