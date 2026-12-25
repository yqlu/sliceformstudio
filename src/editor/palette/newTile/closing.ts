import { defined } from '../../../core/brand.ts';
import { EDGE_UNIT } from '../../../core/geometry/numeric.ts';
import { cross, direction, distance, dot, type Line } from '../../../core/geometry/vector.ts';
import { shapeEdges } from '../../../core/model/shape.ts';
import type { TileShape } from '../../../core/model/tile.ts';
import type { TypedTile } from '../../../core/typed/newTileDef.ts';
import { readSoFar } from './typedSoFar.ts';

/** On the inside, in degrees, for sides that follow each other clockwise. */
export function interiorAngle(before: Line<'tile'>, after: Line<'tile'>): number {
  const [from, to] = [direction(before), direction(after)];
  return 180 - (Math.atan2(cross(from, to), dot(from, to)) * 180) / Math.PI;
}

/** What had to change to close an outline whose sizes don't quite fit together. null for what is as typed. */
export interface Closing {
  /** Of the last side, in edge units. */
  readonly length: number | null;
  /** In degrees, at the start and at the end of the last side. */
  readonly angles: readonly [number, number] | null;
}

/** Differences that nobody would see in the numbers. */
const SAME = { length: 0.0005, angle: 0.005 };

export function closingOf(typed: TypedTile, shape: TileShape): Closing {
  const sides = shapeEdges(shape);
  const side = (index: number) => defined(sides.at(index), 'side');
  const length = distance(...side(-1)) / EDGE_UNIT;
  const angles = [interiorAngle(side(-2), side(-1)), interiorAngle(side(-1), side(0))] as const;
  const equal = (180 * (sides.length - 2)) / sides.length;
  const typedAngles = readSoFar(typed.angles).entries.slice(-2);
  const typedLength = readSoFar(typed.lengths).entries.at(-1)?.value ?? 1;
  return {
    length: Math.abs(length - typedLength) < SAME.length ? null : length,
    angles: angles.every((angle, i) => Math.abs(angle - (typedAngles[i]?.value ?? equal)) < SAME.angle)
      ? null
      : angles,
  };
}
