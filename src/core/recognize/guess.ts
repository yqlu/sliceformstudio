import { exactLength, lengthValue } from '../exact/length.ts';
import { type ExactLength, type PiFraction, piFraction } from '../exact/ring.ts';
import { simpleLengths } from '../exact/simpleLengths.ts';
import { near, roundTo } from '../geometry/numeric.ts';

/** An exact value that could be meant by a measured one. */
export interface Guess<T> {
  readonly value: T;
  /**
   * How far apart the two are, times about how many values there are in one unit that are at least as simple as this
   * one. So the more complicated a value is, the closer it has to be.
   */
  readonly doubt: number;
  /** It is so doubtful that it only counts if the outline closes with it. */
  readonly needsProof?: true;
}

/**
 * Guesses with more doubt are left out. About every tenth random angle or length still looks simple by chance, but
 * hardly ever all those of one outline, and it has to close as well.
 */
export const MAX_DOUBT = 0.01;
/** Guesses with more doubt than MAX_DOUBT, up to this much, need proof. */
const MAX_WITH_PROOF = 0.05;
/** A guess that is better than this is the only one, unless someone may have rounded it. */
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

type Pair<T> = readonly [T, T];

/** Half turns, which is 0.6 degrees. A side of 1 turns by that much if its ends move by 0.25 px in opposite directions. */
const PAIR_TOLERANCE = 0.6 / 180;

/** What two angles are if their sum is known. They can be much farther off than one alone, but need proof then. */
export function guessAnglePair(degrees: Pair<number>, sum: PiFraction): Guess<Pair<PiFraction>> | null {
  const offFrom = (measured: number, { num, den }: PiFraction) => Math.abs(measured / 180 - num / den);
  const [first, second] = degrees;
  let best: Guess<Pair<PiFraction>> | null = null;
  for (let den = 1; den <= MAX_ANGLE_DENOMINATOR; den++) {
    const angle = piFraction(Math.round((first / 180) * den), den);
    const other = piFraction(sum.num * den - angle.num * (den / angle.den) * sum.den, sum.den * den);
    const [off, otherOff] = [offFrom(first, angle), offFrom(second, other)];
    if (Math.max(off, otherOff) > PAIR_TOLERANCE || angle.num <= 0 || other.num <= 0) continue;
    const doubts = [(off + ROUNDING) * angle.den ** 2, (otherOff + ROUNDING) * other.den ** 2] as const;
    const doubt = doubts[0] + doubts[1];
    if (best && best.doubt <= doubt) continue;
    const isSimple = Math.max(...doubts) <= MAX_DOUBT;
    best = { value: [angle, other], doubt, ...(isSimple ? {} : { needsProof: true }) };
  }
  return best;
}

/** How far a guess may be off, in edge units, and how much doubt there may be. */
interface Limits {
  readonly off: number;
  readonly doubt: number;
}
/** 0.2 px. A side can change by that much if both of its ends move by 0.1 px. */
export const LENGTH_TOLERANCE = 0.004;
const MEASURED: Limits = { off: LENGTH_TOLERANCE, doubt: MAX_DOUBT };
/** For numbers with 2 decimals. Someone may have rounded them. */
const ROUNDED: Limits = { off: 0.005 + 1e-6, doubt: MAX_WITH_PROOF };
/** For the last side of a tile, which takes up what all others are off. */
export const REST_TOLERANCE = 0.01;
const REST: Limits = { off: REST_TOLERANCE, doubt: MAX_WITH_PROOF };

/** What is known about the tile and the design that a side is from. */
export interface SideContext {
  /** Q of the tile's angles. */
  readonly order: number;
  /** Lengths that other tiles of the design have for certain, because they close with no others. */
  readonly established: readonly ExactLength[];
  /** The side takes up what all others are off. */
  readonly isRest: boolean;
}

/** The exact lengths that a measured one can stand for, the most likely first. */
export function guessLength(
  length: number,
  { order, established, isRest }: SideContext,
): readonly Guess<ExactLength>[] {
  const isRounded = near(length, roundTo(length, 2), 10 * ROUNDING);
  const limits = isRest ? REST : isRounded ? ROUNDED : MEASURED;
  const guess = (value: ExactLength, howMany: number): Guess<ExactLength> => ({
    value,
    doubt: (Math.abs(lengthValue(value) - length) + ROUNDING) * howMany,
  });
  const isWithin = ({ value, doubt }: Guess<ExactLength>, { off, doubt: most }: Limits) =>
    near(lengthValue(value), length, off) && doubt <= most;

  // Fractions, also if they were rounded: 0.333 is 1/3. And lengths such as the diagonals of regular polygons.
  const simple = simpleLengths(length, order, limits.off).map(({ value, integer, den, cosine }) =>
    guess(value, cosine ? den * cosine.angle.den * cosine.coeff ** 2 * (1 + Math.abs(integer)) : den ** 2),
  );
  const shared = established.map((value) => guess(value, established.length));
  // Any number with up to 4 decimals, just as someone typed it.
  const typed = [100, 1000, 10_000]
    .map((den) => exactLength(Math.round(length * den), [], den))
    .filter((value) => near(lengthValue(value), length, 10 * ROUNDING))
    .map((value) => guess(value, value.denominator ** 2));

  const all = [...simple, ...shared]
    .filter((one) => isWithin(one, limits))
    .map((one) => (isWithin(one, MEASURED) ? one : { ...one, needsProof: true as const }))
    .concat(typed)
    .sort((a, b) => a.doubt - b.doubt);
  const best = all[0];
  if (best && best.doubt < NO_DOUBT && !(isRounded && best.value.denominator > MAX_PLAIN)) return [best];
  const isNew = ({ value }: Guess<ExactLength>, i: number) =>
    !all.slice(0, i).some((other) => near(lengthValue(other.value), lengthValue(value), 1e-9));
  return all.filter(isNew);
}

/** Nobody means another number by 1, 1.5 or 1.25. But 1.9 can be 1.902, the diagonal of a decagon. */
const MAX_PLAIN = 4;
