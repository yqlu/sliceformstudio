import type { Brand } from '../brand.ts';
import { gcd, lcm, wrap } from './integers.ts';

/** 180° · num / den, in lowest terms. */
export interface PiFraction {
  readonly num: number;
  readonly den: number;
}
/**
 * (integer + Σ coeff · 2cos(angle)) / denominator, in unit edges and in lowest terms. φ is 2cos 36° and √2 is
 * 2cos 45°. Use lengthVector to compare two of them, because one length can be written in several ways.
 */
export interface ExactLength {
  readonly integer: number;
  readonly cosines: readonly { readonly coeff: number; readonly angle: PiFraction }[];
  readonly denominator: number;
}
/** Q: every direction in the group is a multiple of 180°/Q. */
export type RingOrder = Brand<number, 'RingOrder'>;
/** 0 … 2Q-1 */
export type RotationStep = Brand<number, 'RotationStep'>;
/**
 * A place as whole multiples of 1, ζ, ζ², … with ζ = e^{iπ/Q}. As few powers as possible, so that equal places
 * have equal numbers.
 */
export type RingVector = Brand<readonly number[], 'RingVector'>;

/** The numbers that exact places are made of. */
export interface RingSize {
  readonly order: RingOrder;
  /** D: vectors count in units of 1/D of an edge. */
  readonly denominator: number;
}

/**
 * Numbers per vector. The bundled designs need 2 to 12, and whole degrees need 96. That is also enough for any two
 * regular polygons with up to 18 sides, except for five pairs with 11, 13 or 17.
 */
const MAX_DEGREE = 96;
/** Enough for lengths with 4 decimals. */
const MAX_DENOMINATOR = 10_000;

/** φ(2Q), the number of powers of ζ that all others are made of. */
export function degreeOf(order: number): number {
  let degree = 2 * order;
  let rest = 2 * order;
  for (let prime = 2; rest > 1; prime++) {
    if (prime * prime > rest) prime = rest;
    if (rest % prime !== 0) continue;
    degree -= degree / prime;
    while (rest % prime === 0) rest /= prime;
  }
  return degree;
}

const isCount = (x: number): boolean => Number.isSafeInteger(x) && x > 0;

/** null if the numbers aren't positive and whole, or if it would take too many of them to write down a place. */
export function ringSize(order: number, denominator: number): RingSize | null {
  // Every order above this has a degree above the limit, so there is no need to find its prime factors.
  if (!isCount(order) || order > MAX_DEGREE ** 2 || degreeOf(order) > MAX_DEGREE) return null;
  if (!isCount(denominator) || denominator > MAX_DENOMINATOR) return null;
  return { order: order as RingOrder, denominator };
}

/** The smallest one that contains all of these. null if that is too large, or if one of these was. */
export function commonSize(sizes: readonly (RingSize | null)[]): RingSize | null {
  let common = ringSize(1, 1);
  for (const size of sizes) {
    common =
      common && size && ringSize(lcm(common.order, size.order), lcm(common.denominator, size.denominator));
  }
  return common;
}

export const sameSize = (a: RingSize, b: RingSize): boolean =>
  a.order === b.order && a.denominator === b.denominator;

/** Whether every place of the smaller ring is also one of the larger. */
export const fitsInto = (small: RingSize, large: RingSize): boolean =>
  large.order % small.order === 0 && large.denominator % small.denominator === 0;

/** Turns wrap around, so -1 is the last step and 2Q is no turn at all. */
export const rotationStep = (step: number, order: RingOrder): RotationStep =>
  wrap(step, 2 * order) as RotationStep;

export function piFraction(num: number, den: number): PiFraction {
  const divisor = gcd(num, den) * Math.sign(den);
  return { num: num / divisor, den: den / divisor };
}

export const fractionRadians = ({ num, den }: PiFraction): number => (Math.PI * num) / den;
