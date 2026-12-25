import type { TypedNumber } from '../exact/expression.ts';
import { exactLength, lengthValue } from '../exact/length.ts';
import { asAngle, asLength } from '../exact/number.ts';
import { type ExactLength, type PiFraction, piFraction } from '../exact/ring.ts';
import { cosinesFor } from '../recognize/guess.ts';

/** A typed decimal, which may be rounded. */
export interface Decimal {
  readonly value: number;
  /** One in the last place. */
  readonly step: number;
}

/** null for whole numbers and for anything that isn't just a decimal. Nobody who types 360/7 needs help. */
export function asDecimal(text: string, { from, to, value }: TypedNumber): Decimal | null {
  const decimals = /^\d*\.(\d+)\s*[°º]?$/.exec(text.slice(from, to))?.[1];
  return decimals === undefined ? null : { value, step: 10 ** -decimals.length };
}

const NOISE = 1e-12;

/** Whether two values differ by more than rounding errors in the last bits. */
export const differs = (a: number, b: number): boolean => Math.abs(a - b) > NOISE;

/** Whether a decimal is this number rounded, or cut off after the last place. But not if it is the number itself. */
function standsFor({ value, step }: Decimal, exact: number): boolean {
  const off = exact - value;
  return differs(exact, value) && off > -step / 2 - NOISE && off < step - NOISE;
}

/** An exact value that a decimal can stand for. */
interface Candidate<T> {
  readonly exact: T;
  /**
   * About how many values there are, within one step of the decimal, that are at least as simple as this one. The more
   * there are, the more likely it is that this one is there by chance.
   */
  readonly byChance: number;
}

const byLikelihood = (a: Candidate<unknown>, b: Candidate<unknown>): number => a.byChance - b.byChance;

const MAX_BY_CHANCE = 0.12;
/**
 * For lengths with more than two decimals. The other limit would let in values there that nobody means, such as
 * 3*sqrt(2) - 3 for 1.243.
 */
const MAX_BY_CHANCE_IF_LONG = 0.025;

/** Enough for whole degrees. */
const MAX_ANGLE_DENOMINATOR = 180;
/** Angles come from regular polygons, and those have up to 18 sides. */
const ANGLE_FACTORS = [2, 3, 5, 7, 11, 13, 17];

const ANGLE_DENOMINATORS = Array.from({ length: MAX_ANGLE_DENOMINATOR }, (_, i) => i + 1).filter(
  (den) =>
    ANGLE_FACTORS.reduce((rest, factor) => {
      let left = rest;
      while (left % factor === 0) left /= factor;
      return left;
    }, den) === 1,
);

export const inDegrees = ({ num, den }: PiFraction): number => (180 * num) / den;

/** The angle that a rounded number of degrees probably stands for. */
export function angleFor(entry: TypedNumber, decimal: Decimal | null): PiFraction | null {
  const asTyped = entry.exact && asAngle(entry.exact);
  if (!decimal || (asTyped && asTyped.den <= MAX_ANGLE_DENOMINATOR)) return null;
  const [best] = ANGLE_DENOMINATORS.flatMap((den) => {
    const below = Math.floor((decimal.value / 180) * den);
    const byChance = (decimal.step * den ** 2) / 180;
    return [below, below + 1]
      .map((num) => ({ exact: piFraction(num, den), byChance }))
      .filter(({ exact }) => standsFor(decimal, inDegrees(exact)));
  }).sort(byLikelihood);
  return best && best.byChance <= MAX_BY_CHANCE ? best.exact : null;
}

/** What else is known about the tile that a length is for. */
export interface LengthContext {
  /** Q of its angles, which say what cosines to expect. */
  readonly order: number;
  /** Sides of other tiles that it may be meant to fit onto. */
  readonly others: readonly ExactLength[];
}

/** All lengths that a decimal can stand for, the most likely first. */
export function lengthsFor(
  decimal: Decimal,
  { order, others }: LengthContext,
): readonly Candidate<ExactLength>[] {
  const fractions = Array.from({ length: 12 }, (_, i) => i + 1).map((den) => ({
    exact: exactLength(Math.round(decimal.value * den), [], den),
    howMany: 0.3 * den ** 2,
  }));
  const withCosine = cosinesFor(order).flatMap((angle) =>
    [1, 2].flatMap((den) =>
      [-3, -2, -1, 1, 2, 3].map((coeff) => {
        const cosines = [{ coeff, angle }];
        const integer = Math.round(decimal.value * den - lengthValue(exactLength(0, cosines)));
        const howMany = den * angle.den * Math.abs(coeff) * (1 + Math.abs(integer));
        return { exact: exactLength(integer, cosines, den), howMany };
      }),
    ),
  );
  const fitting = others.map((exact) => ({ exact, howMany: others.length }));
  return [...fractions, ...withCosine, ...fitting]
    .filter(({ exact }) => standsFor(decimal, lengthValue(exact)))
    .map(({ exact, howMany }) => ({ exact, byChance: howMany * decimal.step }))
    .sort(byLikelihood);
}

/** Lengths such as 1.25 or 0.35 are normally meant as they are. */
const ROUND_NUMBER = 20;

/** The length that a rounded number probably stands for, whether or not the outline closes with it. */
export function lengthFor(
  entry: TypedNumber,
  decimal: Decimal | null,
  context: LengthContext,
): ExactLength | null {
  const asTyped = entry.exact && asLength(entry.exact);
  if (!decimal || (asTyped && asTyped.denominator <= ROUND_NUMBER)) return null;
  const [best] = lengthsFor(decimal, context);
  const limit = decimal.step < 0.005 ? MAX_BY_CHANCE_IF_LONG : MAX_BY_CHANCE;
  return best && best.byChance <= limit ? best.exact : null;
}
