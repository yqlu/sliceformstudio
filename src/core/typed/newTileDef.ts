import { defined, err, ok, type Result, tileDefId } from '../brand.ts';
import { type ExpressionMistake, parseList, type TypedNumber } from '../exact/expression.ts';
import { UNIT } from '../exact/length.ts';
import { asAngle, asLength } from '../exact/number.ts';
import { type ExactLength, type PiFraction, piFraction } from '../exact/ring.ts';
import { near, toRadians } from '../geometry/numeric.ts';
import { distance, samePlace } from '../geometry/vector.ts';
import { isPolygon } from '../model/exactShape.ts';
import { centered, walkPolygon } from '../model/shape.ts';
import type { ExactShape, TileDef, TileShape } from '../model/tile.ts';
import { LEAST_CREASE, TYPED_GAP } from '../tolerances.ts';

export const REGULAR_SIDES = { min: 3, max: 18 } as const;

export type RegularTileError = { readonly kind: 'sidesOutOfRange' };

/** A regular polygon with sides of one edge unit and no motif yet. */
export function regularTileDef(sides: number, newId: () => string): Result<TileDef, RegularTileError> {
  const allowed = Number.isInteger(sides) && sides >= REGULAR_SIDES.min && sides <= REGULAR_SIDES.max;
  return allowed ? ok(newTileDef({ kind: 'regular', sides }, newId)) : err({ kind: 'sidesOutOfRange' });
}

/**
 * What someone typed into the tile editor, for example "[1, phi, 1, phi]". Entries can be anything that parseNumber
 * reads. With nothing in it, all are equal.
 */
export interface TypedTile {
  /** In edge units. lengths[i] is edge i. */
  readonly lengths: string;
  /** Interior angles in degrees. angles[i] is the corner where edge i ends, which is vertex i + 1. */
  readonly angles: string;
}

export const isBlank = (text: string): boolean => text.trim() === '';

type ValueMistake = 'lengthNotPositive' | 'lengthTooLarge' | 'angleOutOfRange';

/** `at` is the character where a mistake is, from 0. `index` is the place of a bad value in its list, also from 0. */
export type TypedTileError =
  | { readonly kind: 'blank' }
  | { readonly kind: ExpressionMistake; readonly field: keyof TypedTile; readonly at: number }
  | { readonly kind: 'tooFewSides'; readonly field: keyof TypedTile }
  | {
      readonly kind: ValueMistake;
      readonly field: keyof TypedTile;
      readonly at: number;
      readonly index: number;
    }
  | { readonly kind: 'differentCounts'; readonly lengths: number; readonly angles: number }
  /** In degrees. */
  | { readonly kind: 'wrongAngleSum'; readonly sum: number; readonly expected: number }
  /** The last side ends this far from the start of the first one, in edge units. */
  | { readonly kind: 'doesNotClose'; readonly gap: number };

/**
 * A tile with the typed sides and angles and no motif yet. Its shape is exact if the angles are fractions of 180 degrees
 * and the outline closes exactly. Otherwise the angles may be off by 0.57 degrees in total, and the outline may miss its
 * start by 2.5 px. The last side then takes up the difference.
 */
export function typedTileDef(typed: TypedTile, newId: () => string): Result<TileDef, TypedTileError> {
  const outline = readOutline(typed);
  return outline.ok ? ok(newTileDef(outline.value.shape, newId)) : outline;
}

export interface TypedOutline {
  readonly shape: TileShape;
  /** How far the end of the last side, as typed, is from the start of the first one. In edge units. */
  readonly gap: number;
}

export function readOutline(typed: TypedTile): Result<TypedOutline, TypedTileError> {
  const sides = readSides(typed);
  if (!sides.ok) return sides;
  const { lengths, angles } = sides.value;

  const sum = angles.reduce((total, angle) => total + angle.degrees, 0);
  const expected = 180 * (angles.length - 2);
  if (!near(toRadians(sum), toRadians(expected), LEAST_CREASE)) {
    return err({ kind: 'wrongAngleSum', sum, expected });
  }
  const corners = angles.map((_, vertex) => defined(angles.at(vertex - 1), 'angle'));
  const outline = walkPolygon(
    lengths.map(({ value }) => value),
    corners.map(({ degrees }) => toRadians(degrees)),
  );
  const start = defined(outline[0], 'first vertex');
  const end = defined(outline.at(-1), 'end of the outline');
  const gap = distance(start, end);
  if (!samePlace(start, end, TYPED_GAP)) return err({ kind: 'doesNotClose', gap });
  const exact: ExactShape = {
    kind: 'exact',
    angles: corners.flatMap(({ exact }) => exact ?? []),
    lengths: lengths.flatMap(({ exact }) => exact ?? []),
  };
  const isComplete = [exact.angles, exact.lengths].every((list) => list.length === outline.length - 1);
  const shape: TileShape =
    isComplete && isPolygon(exact) ? exact : { kind: 'measured', vertices: centered(outline.slice(0, -1)) };
  return ok({ shape, gap });
}

interface Sides {
  readonly lengths: readonly { readonly value: number; readonly exact: ExactLength | null }[];
  readonly angles: readonly { readonly degrees: number; readonly exact: PiFraction | null }[];
}

/** As many lengths as angles, all of them possible. */
function readSides(typed: TypedTile): Result<Sides, TypedTileError> {
  if (isBlank(typed.lengths) && isBlank(typed.angles)) return err({ kind: 'blank' });
  const angles = isBlank(typed.angles) ? null : readList(typed, 'angles');
  if (angles && !angles.ok) return angles;
  const lengths = isBlank(typed.lengths) ? null : readList(typed, 'lengths');
  if (lengths && !lengths.ok) return lengths;
  if (angles && lengths && angles.value.length !== lengths.value.length) {
    return err({ kind: 'differentCounts', lengths: lengths.value.length, angles: angles.value.length });
  }
  const count = (lengths ?? angles)?.value.length ?? 0;
  const equalAngle = { degrees: (180 * (count - 2)) / count, exact: piFraction(count - 2, count) };
  const equalLength = { value: 1, exact: UNIT };
  return ok({
    lengths:
      lengths?.value.map(({ value, exact }) => ({ value, exact: exact && asLength(exact) })) ??
      Array.from({ length: count }, () => equalLength),
    angles:
      angles?.value.map(({ value, exact }) => ({ degrees: value, exact: exact && asAngle(exact) })) ??
      Array.from({ length: count }, () => equalAngle),
  });
}

const newTileDef = (shape: TileShape, newId: () => string): TileDef => ({
  id: tileDefId(newId()),
  shape,
  motif: { kind: 'none' },
});

/** Edge units, which is 14 km on paper. Far larger tiles would have places with numbers that no file can have. */
const MAX_LENGTH = 1e6;

function mistakeIn(field: keyof TypedTile, value: number): ValueMistake | null {
  if (field === 'angles') return value > 0 && value < 360 ? null : 'angleOutOfRange';
  if (value > MAX_LENGTH) return 'lengthTooLarge';
  return value > 0 ? null : 'lengthNotPositive';
}

/** Reports the first mistake only. */
function readList(typed: TypedTile, field: keyof TypedTile): Result<readonly TypedNumber[], TypedTileError> {
  const list = parseList(typed[field]);
  if (!list.ok) return err({ ...list.error, field });
  if (list.value.length < 3) return err({ kind: 'tooFewSides', field });
  for (const [index, { value, from }] of list.value.entries()) {
    const kind = mistakeIn(field, value);
    if (kind) return err({ kind, field, at: from, index });
  }
  return list;
}
