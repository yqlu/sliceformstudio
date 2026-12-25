import { ringOf } from './cyclotomicRing.ts';
import { gcd } from './integers.ts';
import {
  commonSize,
  type ExactLength,
  fractionRadians,
  type PiFraction,
  piFraction,
  type RingSize,
  type RingVector,
  ringSize,
} from './ring.ts';

/** (integer + Σ coeff · 2cos(angle)) / denominator, brought to lowest terms. */
export function exactLength(
  integer: number,
  cosines: ExactLength['cosines'] = [],
  denominator = 1,
): ExactLength {
  const kept = cosines.filter(({ coeff }) => coeff !== 0);
  const divisor = gcd(denominator, integer, ...kept.map(({ coeff }) => coeff));
  return {
    // Adding 0 turns -0 into 0.
    integer: integer / divisor + 0,
    cosines: kept.map(({ coeff, angle }) => ({ coeff: coeff / divisor, angle })),
    denominator: denominator / divisor,
  };
}

/** One edge unit. */
export const UNIT = exactLength(1);

/** In edge units. */
export const lengthValue = ({ integer, cosines, denominator }: ExactLength): number =>
  cosines.reduce((sum, { coeff, angle }) => sum + coeff * 2 * Math.cos(fractionRadians(angle)), integer) /
  denominator;

/** The smallest ring that has this length in it. null if that is too large. */
export const sizeOfLength = ({ cosines, denominator }: ExactLength): RingSize | null =>
  commonSize([ringSize(1, denominator), ...cosines.map(({ angle }) => ringSize(angle.den, 1))]);

/** An edge of this length that points right. The ring has to contain the length. */
export function lengthVector({ integer, cosines, denominator }: ExactLength, size: RingSize): RingVector {
  const ring = ringOf(size.order);
  const sum = cosines.reduce(
    (total, { coeff, angle }) => {
      const step = stepsOf(angle, size);
      return ring.add(total, ring.times(ring.add(ring.power(step), ring.power(-step)), coeff));
    },
    ring.times(ring.power(0), integer),
  );
  return ring.times(sum, size.denominator / denominator);
}

/** A direction in steps of 180°/Q. */
export const stepsOf = ({ num, den }: PiFraction, { order }: RingSize): number => num * (order / den);

/** Reads a length back from an edge that points right or left. null if it points anywhere else. */
export function lengthFromVector(vector: RingVector, { order, denominator }: RingSize): ExactLength | null {
  const ring = ringOf(order);
  if (!ring.equals(vector, ring.conjugate(vector))) return null;
  // The cosines that all others are made of are 2cos(k · 180°/Q) for k < middle + 1. Turning by `middle` steps puts
  // both halves of each, ζ^k and ζ^-k, among the first powers of ζ, which are the numbers of a vector.
  const middle = Math.max(0, ring.degree / 2 - 1);
  const turned = ring.rotate(vector, middle);
  const cosines = turned.slice(middle + 1).map((coeff, i) => ({ coeff, angle: piFraction(i + 1, order) }));
  return exactLength(turned[middle] ?? 0, cosines, denominator);
}
