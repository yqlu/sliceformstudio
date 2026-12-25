import { defined, err, ok, type Result } from '../brand.ts';
import { commonSize, type ExactLength, ringSize } from '../exact/ring.ts';
import { bestFit } from '../geometry/fit.ts';
import { EDGE_UNIT } from '../geometry/numeric.ts';
import { type Polygon, polygonEdges } from '../geometry/polygon.ts';
import type { Affine } from '../geometry/space.ts';
import { cross, direction, dot, type Line, norm } from '../geometry/vector.ts';
import { headingsOf, isPolygon, isUnitRegular, type KnownShape } from '../model/exactShape.ts';
import { shapeVertices } from '../model/shape.ts';
import type { ExactShape } from '../model/tile.ts';
import { guessAngle, guessLength } from './guess.ts';
import { findSides } from './sides.ts';

/**
 * px. How far a vertex may move when a shape is recognized. That is 0.03 mm, less than paper is thick. Someone who typed
 * 1.617 for φ needs 0.04.
 */
const SHAPE_TOLERANCE = 0.1;

/** An exact shape that a measured one can stand for. */
export interface Reading {
  readonly measured: Polygon<'tile'>;
  /** With the same corners and sides, in the same order. */
  readonly shape: KnownShape;
  /** From the frame of the exact shape to that of the measured one. */
  readonly toMeasured: Affine<'tile', 'tile'>;
  /** px. How far the vertex that moves the most is from where it was. */
  readonly moved: number;
}

/** px. Vertices that move less than this only lose rounding errors. */
const SAME_SHAPE = 1e-5;

/** Whether the exact shape is really another one. */
export const isCorrected = ({ moved }: Reading): boolean => moved > SAME_SHAPE;

export interface ShapeReadings {
  /**
   * The most likely first. They differ only in lengths that the outline says nothing about, such as the sides of a
   * rhombus. Whether these are right shows when the tiles are put together.
   */
  readonly readings: readonly [Reading, ...Reading[]];
  /** Lengths that the shape has for certain, because it wouldn't close without them. */
  readonly established: readonly ExactLength[];
}

/** An angle that isn't a simple fraction, or sides that are no known lengths or don't close with these angles. */
export type ShapeProblem = 'angles' | 'sides';

/** `established` lists lengths that other tiles of the design have for certain. */
export function recognizeShape(
  vertices: Polygon<'tile'>,
  established: readonly ExactLength[],
): Result<ShapeReadings, ShapeProblem> {
  const edges = polygonEdges(vertices);
  const angles = cornersOf(edges).flatMap((degrees) => guessAngle(degrees) ?? []);
  const size = commonSize(angles.map(({ den }) => ringSize(den, 1)));
  if (angles.length < edges.length || !size) return err('angles');

  const lengths = edges.map((edge) => norm(direction(edge)) / EDGE_UNIT);
  const sides = findSides({ lengths, headings: headingsOf(angles, size), size }, (length) =>
    guessLength(length, { order: size.order, established }),
  );
  const [first, ...others] = (sides?.choices ?? []).flatMap(
    (exact) => readAs(vertices, { kind: 'exact', angles, lengths: exact }) ?? [],
  );
  if (!sides || !first) return err('sides');
  return ok({ readings: [first, ...others], established: sides.established });
}

/** Interior angles in degrees. */
const cornersOf = (edges: readonly Line<'tile'>[]): readonly number[] =>
  edges.map((edge, i) => {
    const [before, after] = [direction(defined(edges.at(i - 1), 'edge')), direction(edge)];
    return 180 - (Math.atan2(cross(before, after), dot(before, after)) * 180) / Math.PI;
  });

function readAs(measured: Polygon<'tile'>, exact: ExactShape): Reading | null {
  const shape: KnownShape = isUnitRegular(exact) ? { kind: 'regular', sides: exact.angles.length } : exact;
  if (!isPolygon(shape)) return null;
  const { place, farthest } = bestFit(shapeVertices(shape), measured);
  return farthest > SHAPE_TOLERANCE ? null : { measured, shape, toMeasured: place, moved: farthest };
}
