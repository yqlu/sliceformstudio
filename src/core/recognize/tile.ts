import { defined, err, ok, type Result, radians, type TileDefId } from '../brand.ts';
import { lengthValue } from '../exact/length.ts';
import type { ExactLength } from '../exact/ring.ts';
import { near } from '../geometry/numeric.ts';
import { type Affine, identity } from '../geometry/space.ts';
import type { Successor } from '../model/colors.ts';
import { isKnown, type KnownShape } from '../model/exactShape.ts';
import { shapeVertices } from '../model/shape.ts';
import type { MeasuredShape, TileDef } from '../model/tile.ts';
import { generateStrands } from '../pattern/generate.ts';
import { type Reading, recognizeShape, type ShapeProblem, type ShapeReadings } from './shape.ts';
import { findSuccessors } from './strands.ts';

/** What a tile definition is with an exact shape. */
export interface TileReading extends Reading {
  readonly def: TileDef;
  /** For each strand of the motif before, the one in its place now. null if the shape was exact already. */
  readonly successors: readonly Successor[] | null;
  /** Every strand has as many corners as before. */
  readonly keepsCorners: boolean;
}

/** The most likely first. */
export type TileReadings = readonly [TileReading, ...TileReading[]];

/** 'motif': with the exact shape, the motif would draw other strands or lead strips through others. */
export type TileProblem = ShapeProblem | 'motif';

export function readTiles(
  palette: readonly TileDef[],
): ReadonlyMap<TileDefId, Result<TileReadings, TileProblem>> {
  const shapes = readShapes(palette.flatMap(({ shape }) => (isKnown(shape) ? [] : [shape])));
  return new Map(
    palette.map((def) => {
      const { shape } = def;
      if (isKnown(shape)) return [def.id, ok([unchanged(def, shape)])] as const;
      return [def.id, withMotif(def, defined(shapes.get(shape), 'shape'))] as const;
    }),
  );
}

/** Each shape can have lengths that only another one tells for certain. */
function readShapes(
  shapes: readonly MeasuredShape[],
): ReadonlyMap<MeasuredShape, Result<ShapeReadings, ShapeProblem>> {
  const read = new Map<MeasuredShape, Result<ShapeReadings, ShapeProblem>>();
  const established: ExactLength[] = [];
  // Every round but the last finds a length, and then all are read again. Normally that is once.
  for (let round = 0; round <= shapes.length; round++) {
    const known = established.length;
    for (const shape of shapes) {
      const result = recognizeShape(shape.vertices, established);
      read.set(shape, result);
      for (const length of result.ok ? result.value.established : []) {
        const isKnownLength = established.some((other) =>
          near(lengthValue(other), lengthValue(length), 1e-9),
        );
        if (!isKnownLength) established.push(length);
      }
    }
    if (established.length === known) break;
  }
  return read;
}

const unchanged = (def: TileDef, shape: KnownShape): TileReading => ({
  def,
  shape,
  measured: shapeVertices(shape),
  toMeasured: identity(),
  moved: 0,
  successors: null,
  keepsCorners: true,
});

function withMotif(
  def: TileDef,
  read: Result<ShapeReadings, ShapeProblem>,
): Result<TileReadings, TileProblem> {
  if (!read.ok) return read;
  const [first, ...others] = read.value.readings.flatMap((reading): readonly TileReading[] => {
    const { shape, toMeasured } = reading;
    const exact: TileDef = { ...def, shape, ...turned(def, toMeasured) };
    const [before, after] = [generateStrands(def), generateStrands(exact)];
    const successors = findSuccessors(before, after, toMeasured);
    if (!successors) return [];
    const keepsCorners = successors.every(
      ({ strand }, old) => after[strand]?.vertices.length === before[old]?.vertices.length,
    );
    return [{ ...reading, def: exact, successors, keepsCorners }];
  });
  return first ? ok([first, ...others]) : err('motif');
}

/** Radians. Less than this comes from fitting a corrected shape onto the measured one. */
const SMALL_TURN = 0.002;

/** Tiles look the same in the palette, although their frame is another one. */
function turned({ turn = radians(0) }: TileDef, { a, b }: Affine<'tile', 'tile'>): Pick<TileDef, 'turn'> {
  const by = Math.atan2(b, a);
  if (Math.abs(by) < SMALL_TURN) return {};
  const sum = turn + by;
  return { turn: radians(Math.atan2(Math.sin(sum), Math.cos(sum))) };
}
