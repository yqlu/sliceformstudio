import { defined, err, ok, type Result, tileDefId } from '../brand.ts';
import { near, TOLERANCE } from '../geometry/numeric.ts';
import { samePlace } from '../geometry/vector.ts';
import { centered, walkPolygon } from '../model/shape.ts';
import type { TileDef, TileShape } from '../model/tile.ts';

export const REGULAR_SIDES = { min: 3, max: 18 } as const;

export type RegularTileError = { readonly kind: 'sidesOutOfRange' };

/** A regular polygon with sides of one edge unit and no motif yet. */
export function regularTileDef(sides: number, newId: () => string): Result<TileDef, RegularTileError> {
  const allowed = Number.isInteger(sides) && sides >= REGULAR_SIDES.min && sides <= REGULAR_SIDES.max;
  return allowed ? ok(newTileDef({ kind: 'regular', sides }, newId)) : err({ kind: 'sidesOutOfRange' });
}

/** What someone typed into the tile editor, for example "[1,1,1,1]". An empty string means all are equal. */
export interface TypedTile {
  /** In edge units. lengths[i] is edge i. */
  readonly lengths: string;
  /** Interior angles in degrees. angles[i] is the corner where edge i ends, which is vertex i + 1. */
  readonly angles: string;
}

/** `index` is the place of the bad value in its list, from 0. */
export type TypedTileError =
  | { readonly kind: 'blank' }
  | { readonly kind: 'notJson' | 'notAList' | 'tooFewSides'; readonly field: keyof TypedTile }
  | { readonly kind: 'notANumber'; readonly field: keyof TypedTile; readonly index: number }
  | { readonly kind: 'lengthNotPositive' | 'angleOutOfRange'; readonly index: number }
  | { readonly kind: 'differentCounts'; readonly lengths: number; readonly angles: number }
  /** In degrees. */
  | { readonly kind: 'wrongAngleSum'; readonly sum: number; readonly expected: number }
  | { readonly kind: 'doesNotClose' };

/**
 * A tile with the typed sides and angles and no motif yet. Angles may be off by 0.57 degrees in total, and the
 * outline may miss its start by 2.5 px. The last side then takes up the difference.
 */
export function typedTileDef(typed: TypedTile, newId: () => string): Result<TileDef, TypedTileError> {
  if (typed.lengths === '' && typed.angles === '') return err({ kind: 'blank' });
  const angles = typed.angles === '' ? null : parseList(typed.angles, 'angles', checkAngle);
  if (angles && !angles.ok) return angles;
  const lengths = typed.lengths === '' ? null : parseList(typed.lengths, 'lengths', checkLength);
  if (lengths && !lengths.ok) return lengths;

  const sides = (lengths ?? angles)?.value.length ?? 0;
  const equalAngle = (180 * (sides - 2)) / sides;
  const lengthList = lengths?.value ?? Array.from({ length: sides }, () => 1);
  const angleList = angles?.value ?? Array.from({ length: sides }, () => equalAngle);
  if (lengthList.length !== angleList.length) {
    return err({ kind: 'differentCounts', lengths: lengthList.length, angles: angleList.length });
  }
  const sum = angleList.reduce((total, angle) => total + angle, 0);
  const expected = 180 * (sides - 2);
  if (!near(toRadians(sum), toRadians(expected), TOLERANCE.angle)) {
    return err({ kind: 'wrongAngleSum', sum, expected });
  }

  const corners = angleList.map((_, vertex) => toRadians(defined(angleList.at(vertex - 1), 'angle')));
  const outline = walkPolygon(lengthList, corners);
  const start = defined(outline[0], 'first vertex');
  const end = defined(outline.at(-1), 'end of the outline');
  if (!samePlace(start, end, TOLERANCE.closing)) return err({ kind: 'doesNotClose' });
  return ok(newTileDef({ kind: 'measured', vertices: centered(outline.slice(0, -1)) }, newId));
}

const newTileDef = (shape: TileShape, newId: () => string): TileDef => ({
  id: tileDefId(newId()),
  shape,
  motif: { kind: 'none' },
});

const toRadians = (angle: number): number => (angle / 180) * Math.PI;

type ListError = Extract<TypedTileError, { readonly field: keyof TypedTile } | { readonly index: number }>;

const checkLength = (length: number, index: number): ListError | null =>
  length > 0 ? null : { kind: 'lengthNotPositive', index };

const checkAngle = (angle: number, index: number): ListError | null =>
  angle > 0 && angle < 360 ? null : { kind: 'angleOutOfRange', index };

/** Reports the first mistake only. */
function parseList(
  text: string,
  field: keyof TypedTile,
  check: (value: number, index: number) => ListError | null,
): Result<readonly number[], ListError> {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return err({ kind: 'notJson', field });
  }
  if (!Array.isArray(json)) return err({ kind: 'notAList', field });
  if (json.length < 3) return err({ kind: 'tooFewSides', field });
  const numbers: number[] = [];
  for (const [index, value] of json.entries()) {
    if (typeof value !== 'number' || !Number.isFinite(value))
      return err({ kind: 'notANumber', field, index });
    const mistake = check(value, index);
    if (mistake) return err(mistake);
    numbers.push(value);
  }
  return ok(numbers);
}
