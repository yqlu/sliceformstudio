import { defined, type EdgeIndex } from '../brand.ts';
import { ringOf } from '../exact/cyclotomicRing.ts';
import { lengthValue, lengthVector, sizeOfLength, stepsOf, UNIT } from '../exact/length.ts';
import {
  commonSize,
  type ExactLength,
  type PiFraction,
  piFraction,
  type RingSize,
  type RingVector,
  ringSize,
} from '../exact/ring.ts';
import { sameData } from './sameData.ts';
import type { ExactShape, RegularShape, TileDef, TileShape } from './tile.ts';

export type KnownShape = RegularShape | ExactShape;

export const isKnown = (shape: TileShape): shape is KnownShape => shape.kind !== 'measured';

/** For definitions of tiles in exact groups, which all have such a shape. */
export function knownShapeOf({ id, shape }: TileDef): KnownShape {
  if (isKnown(shape)) return shape;
  throw new Error(`Tile definition ${id} is in an exact group but has a measured shape`);
}

/** The direction of edge 0 in the tile frame, in radians. */
export const firstHeading = (shape: KnownShape): number => (shape.kind === 'regular' ? Math.PI : 0);

/** Interior angles and lengths, as an ExactShape lists them. */
interface Sides {
  readonly angles: readonly PiFraction[];
  readonly lengths: readonly ExactLength[];
}

export const sidesOf = (shape: KnownShape): Sides =>
  shape.kind === 'exact'
    ? shape
    : {
        angles: Array.from({ length: shape.sides }, () => piFraction(shape.sides - 2, shape.sides)),
        lengths: Array.from({ length: shape.sides }, () => UNIT),
      };

export const exactSide = (shape: KnownShape, edge: EdgeIndex): ExactLength =>
  defined(sidesOf(shape).lengths[edge], 'side');

/** In edge units. */
export const sideLength = (shape: KnownShape, edge: EdgeIndex): number => lengthValue(exactSide(shape, edge));

/** Whether it can be written down as a regular shape instead. */
export const isUnitRegular = ({ angles, lengths }: ExactShape): boolean =>
  new Set(angles.map(({ num, den }) => num / den)).size === 1 &&
  lengths.every((length) => sameData(length, UNIT));

/** The smallest ring that has all corners of the shape in it, however it is turned. null if that is too large. */
export function sizeOfShape(shape: KnownShape): RingSize | null {
  const { angles, lengths } = sidesOf(shape);
  return commonSize([...angles.map(({ den }) => ringSize(den, 1)), ...lengths.map(sizeOfLength)]);
}

/** Where the edges of a polygon point, in steps of 180°/Q, if edge 0 points right. */
export function headingsOf(angles: readonly PiFraction[], size: RingSize): readonly number[] {
  let heading = 0;
  return angles.map((angle, edge) => {
    if (edge > 0) heading += size.order - stepsOf(angle, size);
    return heading;
  });
}

export interface ExactOutline {
  /** From vertex 0, which is at the origin. */
  readonly vertices: readonly RingVector[];
  /** The direction of each edge, in steps of 180°/Q. */
  readonly headings: readonly number[];
  readonly closes: boolean;
}

const outlines = new WeakMap<KnownShape, Map<string, ExactOutline>>();

/** The outline with edge 0 pointing in the direction `rotation`. The ring has to contain the shape. */
export function outlineOf(shape: KnownShape, size: RingSize, rotation = 0): ExactOutline {
  const known = outlines.get(shape) ?? new Map<string, ExactOutline>();
  outlines.set(shape, known);
  const key = `${size.order}/${size.denominator}/${rotation}`;
  const outline = known.get(key) ?? walk(shape, size, rotation);
  known.set(key, outline);
  return outline;
}

function walk(shape: KnownShape, size: RingSize, rotation: number): ExactOutline {
  const ring = ringOf(size.order);
  const { angles, lengths } = sidesOf(shape);
  const headings = headingsOf(angles, size).map((heading) => heading + rotation);
  const vertices = [ring.zero];
  let at = ring.zero;
  for (const [edge, length] of lengths.entries()) {
    at = ring.add(at, ring.rotate(lengthVector(length, size), defined(headings[edge], 'heading')));
    vertices.push(at);
  }
  return { vertices: vertices.slice(0, -1), headings, closes: ring.equals(at, ring.zero) };
}

/** Whether a shape is a polygon with these angles and sides, which end where they started. */
export function isPolygon(shape: KnownShape): boolean {
  if (shape.kind === 'regular' && !(Number.isInteger(shape.sides) && shape.sides >= 3)) return false;
  const { angles, lengths } = sidesOf(shape);
  const size = sizeOfShape(shape);
  if (!size || angles.length !== lengths.length || !angles.every(isCorner) || !lengths.every(isSide))
    return false;
  const sum = angles.reduce((total, angle) => total + stepsOf(angle, size), 0);
  return sum === (angles.length - 2) * size.order && outlineOf(shape, size).closes;
}

const isCorner = ({ num, den }: PiFraction): boolean => Number.isInteger(num) && num > 0 && num < 2 * den;

const isSide = (length: ExactLength): boolean =>
  [length.integer, ...length.cosines.flatMap(({ coeff, angle }) => [coeff, angle.num])].every(
    Number.isInteger,
  ) && lengthValue(length) > 0;
