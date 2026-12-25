import { lcm } from '../exact/integers.ts';
import { exactLength, lengthValue } from '../exact/length.ts';
import { type ExactLength, type PiFraction, piFraction } from '../exact/ring.ts';
import { near } from '../geometry/numeric.ts';

/** An exact value that could be meant by a measured one. */
export interface Guess<T> {
  readonly value: T;
  /**
   * How far apart the two are, times about how many values there are in one unit that are at least as simple as this
   * one. So the more complicated a value is, the closer it has to be.
   */
  readonly doubt: number;
}

/**
 * Guesses with more doubt are left out. About every tenth random angle or length still looks simple by chance, but
 * hardly ever all those of one outline, and it has to close as well.
 */
export const MAX_DOUBT = 0.01;
/** A guess that is better than this is the only one. */
export const NO_DOUBT = 1e-4;

/** Half turns and edge units. Files have coordinates with 6 decimals, in px. */
const ROUNDING = 1e-7;

/** Enough for whole degrees, and for the angles that two regular polygons leave between them. */
const MAX_ANGLE_DENOMINATOR = 180;

export function guessAngle(degrees: number): PiFraction | null {
  const turn = degrees / 180;
  let best: Guess<PiFraction> | null = null;
  for (let den = 1; den <= MAX_ANGLE_DENOMINATOR; den++) {
    const num = Math.round(turn * den);
    const doubt = (Math.abs(turn - num / den) + ROUNDING) * den ** 2;
    if (doubt < (best?.doubt ?? MAX_DOUBT)) best = { value: piFraction(num, den), doubt };
  }
  return best?.value ?? null;
}

/** Edge units, which is 0.2 px. A side can change by that much if both of its ends move by SHAPE_TOLERANCE. */
export const LENGTH_TOLERANCE = 0.004;

/** What is known about the tile and the design that a length is from. */
export interface LengthContext {
  /** Q of the tile's angles. */
  readonly order: number;
  /** Lengths that other tiles of the design have for certain, because they close with no others. */
  readonly established: readonly ExactLength[];
}

type LengthSource = (length: number, context: LengthContext) => readonly Guess<ExactLength>[];

/** All the ways to recognize a length, except for working it out from the other sides of a tile. */
const SOURCES: readonly LengthSource[] = [
  /** Fractions, also if they were rounded: 0.333 is 1/3. */
  (length) =>
    Array.from({ length: 12 }, (_, i) =>
      guess(length, exactLength(Math.round(length * (i + 1)), [], i + 1), (i + 1) ** 2),
    ).filter(isLikely),

  /** Any number with up to 4 decimals, just as someone typed it. */
  (length) =>
    [100, 1000, 10_000]
      .map((den) => exactLength(Math.round(length * den), [], den))
      .map((value) => guess(length, value, value.denominator ** 2))
      .filter(({ value }) => near(lengthValue(value), length, 10 * ROUNDING)),

  /** Whole and half multiples of 1 and of one cosine, such as the diagonals of regular polygons. */
  (length, { order }) =>
    cosinesFor(order)
      .flatMap((angle) =>
        [1, 2].flatMap((den) =>
          [-3, -2, -1, 1, 2, 3].map((coeff) => {
            const cosines = [{ coeff, angle }];
            const integer = Math.round(length * den - lengthValue(exactLength(0, cosines)));
            const howMany = den * angle.den * coeff ** 2 * (1 + Math.abs(integer));
            return guess(length, exactLength(integer, cosines, den), howMany);
          }),
        ),
      )
      .filter(isLikely),

  (length, { established }) =>
    established.map((value) => guess(length, value, established.length)).filter(isLikely),
];

const guess = (length: number, value: ExactLength, howMany: number): Guess<ExactLength> => ({
  value,
  doubt: (Math.abs(lengthValue(value) - length) + ROUNDING) * howMany,
});

const isLikely = ({ doubt }: Guess<ExactLength>): boolean => doubt <= MAX_DOUBT;

/** The exact lengths that a measured one can stand for, the most likely first. */
export function guessLength(length: number, context: LengthContext): readonly Guess<ExactLength>[] {
  const all = SOURCES.flatMap((source) => source(length, context))
    .filter(({ value }) => near(lengthValue(value), length, LENGTH_TOLERANCE))
    .sort((a, b) => a.doubt - b.doubt);
  const best = all[0];
  if (best && best.doubt < NO_DOUBT) return [best];
  const isNew = ({ value }: Guess<ExactLength>, i: number) =>
    !all.slice(0, i).some((other) => near(lengthValue(other.value), lengthValue(value), 1e-9));
  return all.filter(isNew);
}

/**
 * The angles below 90 degrees whose cosines a length may need. The angles of a tile don't always tell: a rectangle can
 * be √2, φ or √3 long. Cosines of 60 degrees are whole numbers.
 */
export function cosinesFor(order: number): readonly PiFraction[] {
  const orders = [1, 4, 5, 6].map((extra) => lcm(order, extra));
  const angles = orders.flatMap((q) =>
    Array.from({ length: Math.ceil(q / 2) - 1 }, (_, i) => piFraction(i + 1, q)),
  );
  return [...new Map(angles.map((angle) => [angle.num / angle.den, angle])).values()].filter(
    ({ den }) => den > 3,
  );
}
