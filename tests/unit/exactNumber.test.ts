import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { defined } from '../../src/core/brand.ts';
import { ringOf } from '../../src/core/exact/cyclotomicRing.ts';
import { exactLength, lengthValue, UNIT } from '../../src/core/exact/length.ts';
import {
  add,
  asAngle,
  asFraction,
  asLength,
  type ExactNumber,
  fraction,
  isZero,
  multiply,
  negate,
  reciprocal,
  squareRoot,
  twiceCosine,
} from '../../src/core/exact/number.ts';
import { piFraction, ringSize } from '../../src/core/exact/ring.ts';

const must = (x: ExactNumber | null): ExactNumber => defined(x, 'number');
const whole = (n: number) => fraction(BigInt(n), 1n);
const ONE = whole(1);
const PHI = must(twiceCosine(piFraction(1, 5)));
const minus = (a: ExactNumber, b: ExactNumber) => must(add(a, negate(b)));
const isSame = (a: ExactNumber, b: ExactNumber) => isZero(minus(a, b));

function valueIn({ order, powers, denominator }: ExactNumber): number {
  const vector = powers.map(Number);
  const ring = ringOf(order);
  if (!ring.isVector(vector)) throw new Error('Too large to be compared');
  const { x, y } = ring.value(vector);
  expect(y).toBeCloseTo(0, 6);
  return x / Number(denominator);
}

/** Sums of a fraction and two cosines, in rings that can always be combined. */
const anyNumber = fc
  .tuple(
    fc.integer({ min: -20, max: 20 }),
    fc.integer({ min: 1, max: 12 }),
    fc.array(fc.tuple(fc.integer({ min: -3, max: 3 }), fc.nat(60)), { maxLength: 2 }),
    fc.constantFrom(3, 4, 5, 6, 10, 12, 15),
  )
  .map(([num, den, cosines, order]) =>
    cosines.reduce(
      (sum, [factor, step]) =>
        must(add(sum, must(multiply(whole(factor), must(twiceCosine(piFraction(step, order))))))),
      fraction(BigInt(num), BigInt(den)),
    ),
  );

describe('an exact number', () => {
  test('follows the rules of arithmetic', async () => {
    await fc.assert(
      fc.property(anyNumber, anyNumber, anyNumber, (a, b, c) => {
        const sum = must(add(a, b));
        const product = must(multiply(a, b));
        expect(valueIn(sum)).toBeCloseTo(valueIn(a) + valueIn(b), 8);
        expect(valueIn(product)).toBeCloseTo(valueIn(a) * valueIn(b), 6);
        expect(isSame(product, must(multiply(b, a)))).toBe(true);
        const both = must(add(must(multiply(a, c)), must(multiply(b, c))));
        expect(isSame(must(multiply(sum, c)), both)).toBe(true);
        expect(isZero(minus(a, a))).toBe(true);
      }),
      { numRuns: 300 },
    );
  });

  test('times its reciprocal is 1', async () => {
    await fc.assert(
      fc.property(anyNumber, (a) => {
        fc.pre(!isZero(a));
        expect(isSame(must(multiply(a, must(reciprocal(a)))), ONE)).toBe(true);
      }),
      { numRuns: 300 },
    );
  });

  test('has no reciprocal if it is 0', () => {
    expect(reciprocal(whole(0))).toBeNull();
    expect(reciprocal(minus(must(multiply(PHI, PHI)), must(add(PHI, ONE))))).toBeNull();
  });

  test('is in lowest terms, with the sign on top', () => {
    expect(fraction(6n, -4n)).toEqual(fraction(-3n, 2n));
    expect(asFraction(fraction(6n, -4n))).toEqual([-3n, 2n]);
    expect(asFraction(fraction(0n, -7n))).toEqual([0n, 1n]);
    expect(asFraction(PHI)).toBeNull();
  });

  test('is never rounded, however large it gets', () => {
    let [power, back] = [PHI, must(reciprocal(PHI))];
    for (let i = 0; i < 12; i++) [power, back] = [must(multiply(power, power)), must(multiply(back, back))];
    expect(power.powers.some((x) => x > 10n ** 800n)).toBe(true);
    expect(isSame(must(multiply(power, back)), ONE)).toBe(true);
    expect(asLength(power)).toBeNull();
  });

  test('is not computed in rings that are too large', () => {
    const cosine = (den: number) => twiceCosine(piFraction(1, den));
    expect(cosine(97)).not.toBeNull();
    expect(cosine(101)).toBeNull();
    expect(add(must(cosine(97)), must(cosine(5)))).toBeNull();
    expect(multiply(must(cosine(97)), must(cosine(5)))).toBeNull();
  });
});

describe('a square root', () => {
  test('of a whole number is exact if its prime factors are small enough', () => {
    const missing: number[] = [];
    for (let n = 0; n <= 150; n++) {
      const root = squareRoot(whole(n));
      if (!root) {
        missing.push(n);
        continue;
      }
      expect(isSame(must(multiply(root, root)), whole(n)), `${n}`).toBe(true);
      expect(valueIn(root), `${n}`).toBeCloseTo(Math.sqrt(n), 8);
    }
    expect(missing.slice(0, 5)).toEqual([58, 59, 62, 67, 71]);
  });

  test('of a fraction is exact as well', () => {
    const half = must(squareRoot(fraction(1n, 2n)));
    expect(isSame(must(multiply(half, half)), fraction(1n, 2n))).toBe(true);
    expect(asFraction(must(squareRoot(fraction(9n, 4n))))).toEqual([3n, 2n]);
  });

  test('is not found for other numbers', () => {
    expect(squareRoot(PHI)).toBeNull();
    expect(squareRoot(whole(-4))).toBeNull();
    expect(squareRoot(whole(1009))).toBeNull();
  });
});

describe('as a length or an angle', () => {
  test('it is what the rest of the core uses', () => {
    expect(asLength(ONE)).toEqual(UNIT);
    expect(asLength(PHI)).toEqual(exactLength(0, [{ coeff: 1, angle: piFraction(1, 5) }]));
    expect(asLength(must(reciprocal(PHI)))).toEqual(exactLength(-1, [{ coeff: 1, angle: piFraction(1, 5) }]));
    expect(asAngle(fraction(360n, 7n))).toEqual({ num: 2, den: 7 });
    expect(asAngle(whole(90))).toEqual({ num: 1, den: 2 });
    expect(asAngle(whole(-36))).toEqual({ num: -1, den: 5 });
    expect(asAngle(whole(0))).toEqual({ num: 0, den: 1 });
  });

  test('it keeps its value', async () => {
    await fc.assert(
      fc.property(anyNumber, (a) => {
        expect(lengthValue(defined(asLength(a), 'length'))).toBeCloseTo(valueIn(a), 9);
      }),
      { numRuns: 200 },
    );
  });

  test('it is refused if no ring could contain it', () => {
    expect(asLength(fraction(1n, 10_000n))).not.toBeNull();
    expect(asLength(fraction(1n, 10_001n))).toBeNull();
    expect(asLength(whole(2 ** 41))).toBeNull();
    expect(ringSize(18_000, 1)).toBeNull();
    expect(asAngle(fraction(5143n, 100n))).toBeNull();
    expect(asAngle(PHI)).toBeNull();
    expect(asAngle(fraction(10n ** 400n, 1n))).toBeNull();
  });
});
