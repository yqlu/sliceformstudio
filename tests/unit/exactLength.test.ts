import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { closingLengths } from '../../src/core/exact/closing.ts';
import { ringOf } from '../../src/core/exact/cyclotomicRing.ts';
import {
  exactLength,
  lengthFromVector,
  lengthValue,
  lengthVector,
  sizeOfLength,
  UNIT,
} from '../../src/core/exact/length.ts';
import { type ExactLength, fitsInto, piFraction } from '../../src/core/exact/ring.ts';
import { anySize, endOf, lengthIn, sizeOf, walk } from '../support/exact.ts';

/** 2cos of so many degrees. */
const diagonal = (degrees: number, coeff = 1) => ({ coeff, angle: piFraction(degrees, 180) });
const PHI = exactLength(0, [diagonal(36)]);

describe('an exact length', () => {
  test('has the value that one expects', () => {
    expect(lengthValue(UNIT)).toBe(1);
    expect(lengthValue(PHI)).toBeCloseTo((1 + Math.sqrt(5)) / 2, 12);
    expect(lengthValue(exactLength(0, [diagonal(45)]))).toBeCloseTo(Math.SQRT2, 12);
    expect(lengthValue(exactLength(35, [], 100))).toBe(0.35);
    // The short side in old/octamania.
    const octamania = exactLength(0, [diagonal(22.5), diagonal(67.5, -1)], 2);
    expect(lengthValue(octamania)).toBeCloseTo(1 / (2 * Math.cos(Math.PI / 8)), 12);
  });

  test('is in lowest terms', () => {
    expect(exactLength(15, [], 10)).toEqual({ integer: 3, cosines: [], denominator: 2 });
    expect(exactLength(4, [diagonal(36, 2), diagonal(20, 0)], 6)).toEqual({
      integer: 2,
      cosines: [diagonal(36)],
      denominator: 3,
    });
    expect(exactLength(0)).toEqual({ integer: 0, cosines: [], denominator: 1 });
  });

  test('takes a ring with its cosines and its denominator', () => {
    expect(sizeOfLength(UNIT)).toEqual(sizeOf(1));
    expect(sizeOfLength(PHI)).toEqual(sizeOf(5));
    expect(sizeOfLength(exactLength(0, [diagonal(36), diagonal(45)], 3))).toEqual(sizeOf(20, 3));
    expect(sizeOfLength(exactLength(1, [], 20_000))).toBeNull();
    expect(sizeOfLength(exactLength(0, [diagonal(1), diagonal(180 / 7)]))).toBeNull();
  });

  test('is computed with exactly', () => {
    const size = sizeOf(5);
    const ring = ringOf(size.order);
    const phi = lengthVector(PHI, size);
    expect(ring.multiply(phi, phi)).toEqual(ring.add(phi, ring.power(0)));
    // Two ways to write φ.
    expect(lengthVector(exactLength(1, [diagonal(72)]), size)).toEqual(phi);
  });

  test('becomes a vector and is read back', async () => {
    const lengths = anySize.chain((size) => fc.tuple(fc.constant(size), lengthIn(size)));
    await fc.assert(
      fc.property(lengths, ([size, length]) => {
        const ring = ringOf(size.order);
        const vector = lengthVector(length, size);
        expect(ring.value(vector).x / size.denominator).toBeCloseTo(lengthValue(length), 9);
        expect(ring.value(vector).y).toBeCloseTo(0, 9);
        const again = lengthFromVector(vector, size);
        if (!again) throw new Error('Not read back');
        expect(lengthValue(again)).toBeCloseTo(lengthValue(length), 9);
        const needed = sizeOfLength(again);
        expect(needed && fitsInto(needed, size)).toBe(true);
        expect(lengthVector(again, size)).toEqual(vector);
        // Equal lengths are written in the same way then.
        expect(lengthFromVector(lengthVector(again, size), size)).toEqual(again);
      }),
      { numRuns: 500 },
    );
  });

  test('is not read from an edge in another direction', async () => {
    await fc.assert(
      fc.property(anySize, walk, (size, steps) => {
        const end = endOf(steps, size);
        const { y } = ringOf(size.order).value(end);
        expect(lengthFromVector(end, size) === null).toBe(Math.abs(y) > 1e-9);
      }),
      { numRuns: 300 },
    );
  });
});

describe('the sides that close an outline', () => {
  test('of the pentagon in starter/57, whose last side was typed as 0.696', () => {
    const size = sizeOf(14);
    const others = endOf(
      [5, 11, 17, 23].map((heading) => [1, heading] as const),
      size,
    );
    const [side] = closingLengths(others, [0], size) ?? [];
    expect(side).toEqual({
      integer: 0,
      cosines: [
        { coeff: 1, angle: { num: 3, den: 14 } },
        { coeff: -1, angle: { num: 5, den: 14 } },
      ],
      denominator: 1,
    });
  });

  test('are found again, one or two of them, whatever the others are', async () => {
    const outline = anySize.chain((size) =>
      fc.tuple(
        fc.constant(size),
        fc.array(fc.tuple(lengthIn(size), fc.nat(2 * size.order - 1)), { minLength: 1, maxLength: 2 }),
      ),
    );
    await fc.assert(
      fc.property(outline, ([size, missing]) => {
        const ring = ringOf(size.order);
        const rest = missing.reduce(
          (at, [length, heading]) => ring.subtract(at, ring.rotate(lengthVector(length, size), heading)),
          ring.zero,
        );
        const headings = missing.map(([, heading]) => heading);
        const found = closingLengths(rest, headings, size);
        const [first, second] = headings;
        if (second !== undefined && first !== undefined && (first - second) % size.order === 0) {
          expect(found).toBeNull();
          return;
        }
        const vectors = (lengths: readonly ExactLength[]) =>
          lengths.map((length) => lengthVector(length, size));
        expect(found && vectors(found)).toEqual(vectors(missing.map(([length]) => length)));
      }),
      { numRuns: 500 },
    );
  });

  test('are not there if no lengths would do', () => {
    const size = sizeOf(6);
    const ring = ringOf(size.order);
    expect(closingLengths(ring.power(1), [0], size)).toBeNull();
    expect(closingLengths(ring.power(1), [0, 6], size)).toBeNull();
    expect(closingLengths(ring.power(1), [], size)).toBeNull();
    expect(closingLengths(ring.power(1), [0, 1, 2], size)).toBeNull();
  });
});
