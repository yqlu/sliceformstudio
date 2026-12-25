import * as fc from 'fast-check';
import { defined } from '../../src/core/brand.ts';
import { ringOf } from '../../src/core/exact/cyclotomicRing.ts';
import { exactLength } from '../../src/core/exact/length.ts';
import {
  type ExactLength,
  piFraction,
  type RingSize,
  type RingVector,
  ringSize,
} from '../../src/core/exact/ring.ts';

export const sizeOf = (order: number, denominator = 1): RingSize =>
  defined(ringSize(order, denominator), 'ring size');

/** All orders that are small enough. The largest is 210. */
export const ORDERS: readonly number[] = Array.from({ length: 1000 }, (_, i) => i + 1).filter(
  (order) => ringSize(order, 1) !== null,
);

export const anySize: fc.Arbitrary<RingSize> = fc
  .tuple(fc.constantFrom(...ORDERS), fc.integer({ min: 1, max: 12 }))
  .map(([order, denominator]) => sizeOf(order, denominator));

/** A walk of a few steps in directions that the ring has: how often, and which way. */
export const walk = fc.array(fc.tuple(fc.integer({ min: -9, max: 9 }), fc.nat(500)), { maxLength: 6 });
export type Walk = readonly (readonly [number, number])[];

/** Where it leads. */
export function endOf(steps: Walk, { order }: RingSize): RingVector {
  const ring = ringOf(order);
  return steps.reduce((at, [times, step]) => ring.add(at, ring.times(ring.power(step), times)), ring.zero);
}

/** Lengths that a ring contains, positive or not. */
export const lengthIn = ({ order, denominator }: RingSize): fc.Arbitrary<ExactLength> =>
  fc
    .tuple(
      fc.integer({ min: -9, max: 9 }),
      fc.array(fc.tuple(fc.integer({ min: -4, max: 4 }), fc.nat(order)), { maxLength: 3 }),
    )
    .map(([integer, cosines]) =>
      exactLength(
        integer,
        cosines.map(([coeff, step]) => ({ coeff, angle: piFraction(step, order) })),
        denominator,
      ),
    );
