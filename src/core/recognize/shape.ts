import { defined, err, ok, type Result } from '../brand.ts';
import { stepsOf } from '../exact/length.ts';
import {
  commonSize,
  type ExactLength,
  type PiFraction,
  piFraction,
  type RingSize,
  ringSize,
} from '../exact/ring.ts';
import { bestFit } from '../geometry/fit.ts';
import { EDGE_UNIT } from '../geometry/numeric.ts';
import { type Polygon, polygonEdges } from '../geometry/polygon.ts';
import type { Affine } from '../geometry/space.ts';
import { cross, direction, dot, type Line, norm } from '../geometry/vector.ts';
import { headingsOf, isPolygon, isUnitRegular, type KnownShape } from '../model/exactShape.ts';
import { shapeVertices } from '../model/shape.ts';
import type { ExactShape } from '../model/tile.ts';
import { guessAngle, guessAnglePair, guessLength } from './guess.ts';
import { findSides } from './sides.ts';

/**
 * px. How far a vertex may move when a shape is recognized. That is 0.07 mm on paper. A rectangle that someone typed with
 * 1.41 for √2 needs 0.11.
 */
const SHAPE_TOLERANCE = 0.25;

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
   * rhombus, or of a triangle that also closes if it is a little larger. Which ones are right shows when the tiles are
   * put together.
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
  const known = readAngles(cornersOf(edges));
  if (!known) return err('angles');

  const { angles, size, needProof } = known;
  const outline = {
    lengths: edges.map((edge) => norm(direction(edge)) / EDGE_UNIT),
    headings: headingsOf(angles, size),
    size,
    // Whoever typed a tile gave the sides in order, and the last one closes it, whatever that takes.
    rest: edges.length - 1,
  };
  const sides = findSides(outline, {
    guesses: (length, isRest) => guessLength(length, { order: size.order, established, isRest }),
    canFollow: () => !needProof,
  });
  if (!sides) return err('sides');
  const [first, ...others] = sides.choices.flatMap(
    (exact) => readAs(vertices, { kind: 'exact', angles, lengths: exact }) ?? [],
  );
  return first ? ok({ readings: [first, ...others], established: sides.established }) : err('sides');
}

interface Angles {
  readonly angles: readonly PiFraction[];
  readonly size: RingSize;
  /** Two of them are only right if the outline closes with them. */
  readonly needProof: boolean;
}

/**
 * The last side of a tile takes up what the others are off, so the angles at both of its ends can be off as well. But
 * they have to make up for what all others add up to.
 */
function readAngles(corners: readonly number[]): Angles | null {
  const [first, last] = [defined(corners[0], 'first corner'), defined(corners.at(-1), 'last corner')];
  const between = corners.slice(1, -1).flatMap((degrees) => guessAngle(degrees) ?? []);
  const sizeFor = (angles: readonly PiFraction[]) => commonSize(angles.map(({ den }) => ringSize(den, 1)));
  const size = between.length === corners.length - 2 ? sizeFor(between) : null;
  if (!size) return null;
  const steps = between.reduce((total, angle) => total + stepsOf(angle, size), 0);
  const left = piFraction((corners.length - 2) * size.order - steps, size.order);
  const ends = guessAnglePair([first, last], left);
  if (!ends) return null;
  const angles = [ends.value[0], ...between, ends.value[1]];
  const all = sizeFor(angles);
  return all && { angles, size: all, needProof: ends.needsProof === true };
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
