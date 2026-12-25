import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { liftRotation, liftVector, ringOf } from '../../src/core/exact/cyclotomicRing.ts';
import { gcd, lcm } from '../../src/core/exact/integers.ts';
import {
  commonSize,
  degreeOf,
  fitsInto,
  piFraction,
  type RingSize,
  ringSize,
  rotationStep,
} from '../../src/core/exact/ring.ts';
import { apply, point, rotation } from '../../src/core/geometry/space.ts';
import { anySize, endOf, ORDERS, sizeOf, type Walk, walk } from '../support/exact.ts';

interface Place {
  readonly x: number;
  readonly y: number;
}
/** Coordinates in these tests stay below 60. */
const isNear = (a: Place, b: Place) => Math.hypot(a.x - b.x, a.y - b.y) < 1e-9;

/** The same walk in floating point. */
const endInFloats = (steps: Walk, { order }: RingSize): Place =>
  steps.reduce(
    (at, [times, step]) => ({
      x: at.x + times * Math.cos((Math.PI * step) / order),
      y: at.y + times * Math.sin((Math.PI * step) / order),
    }),
    { x: 0, y: 0 },
  );

describe('a ring', () => {
  test('has as many numbers in a vector as there are numbers below 2Q without a common divisor', () => {
    for (let order = 1; order <= 400; order++) {
      const coprime = Array.from({ length: 2 * order }, (_, i) => i + 1).filter(
        (n) => gcd(n, 2 * order) === 1,
      );
      expect(degreeOf(order)).toBe(coprime.length);
    }
  });

  test('adds, turns, multiplies and mirrors like floating point does', async () => {
    await fc.assert(
      fc.property(anySize, walk, walk, fc.integer({ min: -500, max: 500 }), (size, first, second, step) => {
        const ring = ringOf(size.order);
        const [a, b] = [endOf(first, size), endOf(second, size)];
        const [p, q] = [endInFloats(first, size), endInFloats(second, size)];
        const turned = apply(rotation((Math.PI * step) / size.order), point(p.x, p.y));
        expect(isNear(ring.value(a), p)).toBe(true);
        expect(isNear(ring.value(ring.add(a, b)), { x: p.x + q.x, y: p.y + q.y })).toBe(true);
        expect(isNear(ring.value(ring.subtract(a, b)), { x: p.x - q.x, y: p.y - q.y })).toBe(true);
        expect(isNear(ring.value(ring.times(a, -3)), { x: -3 * p.x, y: -3 * p.y })).toBe(true);
        expect(isNear(ring.value(ring.rotate(a, step)), turned)).toBe(true);
        expect(isNear(ring.value(ring.conjugate(a)), { x: p.x, y: -p.y })).toBe(true);
        const product = { x: p.x * q.x - p.y * q.y, y: p.x * q.y + p.y * q.x };
        expect(isNear(ring.value(ring.multiply(a, b)), product)).toBe(true);
      }),
      { numRuns: 500 },
    );
  });

  test('has the same numbers for the same place, however one gets there', async () => {
    await fc.assert(
      fc.property(anySize, walk, walk, fc.nat(500), (size, steps, detour, from) => {
        const ring = ringOf(size.order);
        const end = endOf(steps, size);
        // Steps in all directions of a regular polygon lead back to where they began.
        const sides = [2, 3, 5, 7].filter((prime) => (2 * size.order) % prime === 0);
        const rounds: Walk = sides.flatMap((n) =>
          Array.from({ length: n }, (_, i) => [1, from + (i * 2 * size.order) / n] as const),
        );
        expect(
          endOf([...steps, ...rounds, ...detour, ...detour.map(([n, step]) => [-n, step] as const)], size),
        ).toEqual(end);
        expect(ring.isVector(end)).toBe(true);
        const other = endOf(detour, size);
        expect(ring.equals(end, other)).toBe(isNear(ring.value(end), ring.value(other)));
      }),
      { numRuns: 500 },
    );
  });

  test('never contains -0, which would be another value in some comparisons', async () => {
    await fc.assert(
      fc.property(anySize, walk, (size, steps) => {
        const ring = ringOf(size.order);
        const end = endOf(steps, size);
        for (const vector of [end, ring.times(end, -1), ring.subtract(end, end), ring.conjugate(end)]) {
          expect(vector.some((x) => Object.is(x, -0))).toBe(false);
        }
      }),
    );
  });

  test('knows its own vectors', () => {
    const ring = ringOf(sizeOf(5).order);
    expect(ring.isVector([1, 2, 3, 4])).toBe(true);
    expect(ring.isVector([1, 2, 3])).toBe(false);
    expect(ring.isVector([1, 2, 3, 4, 0])).toBe(false);
    expect(ring.isVector([1, 2, 3, 0.5])).toBe(false);
    expect(ring.isVector([1, 2, 3, Number.NaN])).toBe(false);
    expect(ring.isVector([1, 2, 3, 2 ** 53])).toBe(false);
  });

  test('is only made once', () => {
    expect(ringOf(sizeOf(36).order)).toBe(ringOf(sizeOf(36, 2).order));
  });
});

describe('the size of a ring', () => {
  test('is limited', () => {
    expect(Math.max(...ORDERS)).toBe(210);
    expect(ORDERS).toContain(180);
    for (const order of [0, -5, 2.5, 211, 360, 10 ** 12, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(ringSize(order, 1)).toBeNull();
    }
    for (const denominator of [0, -1, 0.5, 10_001, Number.NaN]) expect(ringSize(5, denominator)).toBeNull();
    expect(ringSize(5, 10_000)).toEqual({ order: 5, denominator: 10_000 });
  });

  test('allows all but five pairs of regular polygons with up to 18 sides', () => {
    const sides = Array.from({ length: 16 }, (_, i) => i + 3);
    const ordersOf = (n: number) => piFraction(n - 2, n).den;
    const tooLarge = sides.flatMap((a) =>
      sides.filter((b) => a < b && !ringSize(lcm(ordersOf(a), ordersOf(b)), 1)).map((b) => `${a} and ${b}`),
    );
    expect(tooLarge).toEqual(['11 and 13', '11 and 17', '13 and 17', '15 and 17', '16 and 17']);
  });

  test('of several together contains them all', async () => {
    expect(commonSize([])).toEqual({ order: 1, denominator: 1 });
    expect(commonSize([sizeOf(4, 2), sizeOf(6, 3)])).toEqual({ order: 12, denominator: 6 });
    expect(commonSize([sizeOf(4), null])).toBeNull();
    expect(commonSize([sizeOf(16), sizeOf(17)])).toBeNull();
    await fc.assert(
      fc.property(fc.array(anySize, { maxLength: 4 }), (sizes) => {
        const common = commonSize(sizes);
        for (const size of common ? sizes : []) expect(common && fitsInto(size, common)).toBe(true);
      }),
    );
  });
});

test('a place stays where it is in a larger ring', async () => {
  const sizes = fc
    .tuple(anySize, fc.integer({ min: 1, max: 12 }), fc.integer({ min: 1, max: 5 }))
    .map(([from, q, d]) => ({ from, to: ringSize(from.order * q, from.denominator * d) }))
    .filter(({ to }) => to !== null);
  await fc.assert(
    fc.property(sizes, walk, walk, fc.nat(500), ({ from, to }, first, second, turn) => {
      if (!to) return;
      const [small, large] = [ringOf(from.order), ringOf(to.order)];
      const [a, b] = [endOf(first, from), endOf(second, from)];
      const lift = (vector: typeof a) => liftVector(vector, from, to);
      const scale = to.denominator / from.denominator;
      const { x, y } = small.value(a);
      expect(isNear(large.value(lift(a)), { x: x * scale, y: y * scale })).toBe(true);
      expect(lift(small.add(a, b))).toEqual(large.add(lift(a), lift(b)));
      const step = rotationStep(turn, from.order);
      expect(lift(small.rotate(a, step))).toEqual(large.rotate(lift(a), liftRotation(step, from, to)));
      expect(large.equals(lift(a), lift(b))).toBe(small.equals(a, b));
    }),
    { numRuns: 300 },
  );
});

test('turns wrap around', () => {
  const { order } = sizeOf(6);
  expect([-1, 0, 11, 12, 25, -24].map((step) => rotationStep(step, order))).toEqual([11, 0, 11, 0, 1, 0]);
});

test('fractions are in lowest terms', () => {
  expect(piFraction(4, 6)).toEqual({ num: 2, den: 3 });
  expect(piFraction(4, -6)).toEqual({ num: -2, den: 3 });
  expect(piFraction(0, 7)).toEqual({ num: 0, den: 1 });
  expect(lcm()).toBe(1);
  expect(lcm(4, 6, 10)).toBe(60);
});
