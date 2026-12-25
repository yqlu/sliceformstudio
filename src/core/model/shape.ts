import { defined } from '../brand.ts';
import type { ExactLength, PiFraction } from '../exact/ring.ts';
import { EDGE_UNIT, round6 } from '../geometry/numeric.ts';
import { type Polygon, polygonEdges, vertexMean } from '../geometry/polygon.ts';
import { apply, type Point, rotation } from '../geometry/space.ts';
import { direction, distance, type Line, samePlace, subtract } from '../geometry/vector.ts';
import type { TileShape } from './tile.ts';

const verticesOf = new WeakMap<TileShape, Polygon<'tile'>>();
const edgesOf = new WeakMap<TileShape, readonly Line<'tile'>[]>();

export function shapeVertices(shape: TileShape): Polygon<'tile'> {
  let vertices = verticesOf.get(shape);
  if (!vertices) {
    vertices = shape.kind === 'measured' ? shape.vertices : computeVertices(shape);
    verticesOf.set(shape, vertices);
  }
  return vertices;
}

/** Edge i runs from vertex i to vertex i + 1. */
export function shapeEdges(shape: TileShape): readonly Line<'tile'>[] {
  let edges = edgesOf.get(shape);
  if (!edges) {
    edges = polygonEdges(shapeVertices(shape));
    edgesOf.set(shape, edges);
  }
  return edges;
}

export const edgeLengthOf = (line: Line<'tile'>): number => round6(distance(line[0], line[1]));

function computeVertices(shape: Exclude<TileShape, { kind: 'measured' }>): Polygon<'tile'> {
  return shape.kind === 'regular'
    ? regularVertices(shape.sides)
    : centered(walk(shape.lengths.map(lengthValue), shape.angles.map(fractionRadians)));
}

export function regularVertices(sides: number): Polygon<'tile'> {
  const corner = Math.PI * (1 / 2 - 1 / sides);
  const radius = Math.sin(corner) / Math.sin((2 * Math.PI) / sides);
  return centered(
    Array.from({ length: sides }, (_, i) => {
      const angle = (2 * i * Math.PI) / sides + corner;
      return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
    }),
  );
}

/**
 * Walks around a polygon from its side lengths in edge units and its interior angles in radians, where
 * angles[i] is the corner at vertex i. Edge 0 points along +x. Returns the vertices in edge units, followed
 * by the point where the walk ends, which is vertex 0 again if the polygon closes.
 */
export function walkPolygon(lengths: readonly number[], angles: readonly number[]): Polygon<'tile'> {
  let heading = 0;
  let at: Point<'tile'> = { x: 0, y: 0 };
  const visited = [at];
  lengths.forEach((length, i) => {
    at = { x: at.x + length * Math.cos(heading), y: at.y + length * Math.sin(heading) };
    visited.push(at);
    heading += Math.PI - defined(angles[(i + 1) % angles.length], 'corner angle');
  });
  return visited;
}

const walk = (lengths: readonly number[], angles: readonly number[]) =>
  walkPolygon(lengths, angles).slice(0, -1);

/** Edge units to px, with the mean of the vertices at the origin. */
export function centered(vertices: Polygon<'tile'>): Polygon<'tile'> {
  const scaled = vertices.map((v) => ({ x: v.x * EDGE_UNIT, y: v.y * EDGE_UNIT }));
  const mean = vertexMean(scaled);
  return scaled.map((v) => ({ x: round6(v.x - mean.x), y: round6(v.y - mean.y) }));
}

export const fractionRadians = (fraction: PiFraction): number => (Math.PI * fraction.num) / fraction.den;

/** In edge units. */
export const lengthValue = (length: ExactLength): number =>
  length.cosines.reduce(
    (sum, { coeff, angle }) => sum + coeff * 2 * Math.cos(fractionRadians(angle)),
    length.integer,
  );

/**
 * Judged by geometry, within a pixel, so nearly regular tiles count too. Decides whether Star, Rosette and
 * Extended Rosette are offered, and nothing else.
 */
export function isRegular(shape: TileShape): boolean {
  if (shape.kind === 'regular') return true;
  const vertices = shapeVertices(shape);
  const n = vertices.length;
  const last = subtract(defined(vertices[0], 'vertex'), defined(vertices[n - 1], 'vertex'));
  return shapeEdges(shape)
    .slice(0, n - 1)
    .every((edge, i) =>
      samePlace(last, apply(rotation<'tile'>((-2 * Math.PI * (i + 1)) / n), direction(edge))),
    );
}
