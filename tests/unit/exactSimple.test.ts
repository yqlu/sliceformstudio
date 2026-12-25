import { describe, expect, test } from 'vitest';
import { lengthValue } from '../../src/core/exact/length.ts';
import { simpleLengths } from '../../src/core/exact/simpleLengths.ts';

/** Without those that are the same number, such as 1/2 and 2/4. */
const values = (length: number, order: number, reach: number): readonly string[] =>
  [...new Set(simpleLengths(length, order, reach).map(({ value }) => lengthValue(value).toFixed(6)))].sort();

describe('the simple lengths near a number', () => {
  test('are fractions, and multiples of the cosines that tiles have', () => {
    expect(values(1.618, 1, 0.001)).toEqual(['1.618034']);
    expect(values(2.414, 1, 0.001)).toEqual(['2.414214']);
    expect(values(0.866, 1, 0.001)).toEqual(['0.866025']);
    expect(values(0.333, 1, 0.001)).toEqual(['0.333333']);
    expect(values(1.23456, 1, 1e-9)).toEqual([]);
  });

  test('go with the angles of the tile, if those have cosines of their own', () => {
    // 2cos 67.5 degrees, in tiles with eighths of 180 degrees.
    expect(values(0.76537, 8, 0.0001)).toEqual(['0.765367']);
    expect(values(0.76537, 5, 0.0001)).toEqual([]);
  });

  test('are all that are near enough, and written as described', () => {
    const near = simpleLengths(1.37, 7, 0.01);
    const farther = simpleLengths(1.37, 7, 0.1);
    expect(near.length).toBeGreaterThan(5);
    expect(farther.length).toBeGreaterThan(5 * near.length);
    for (const { value, integer, den, cosine } of farther) {
      const part = cosine ? cosine.coeff * 2 * Math.cos((Math.PI * cosine.angle.num) / cosine.angle.den) : 0;
      expect(lengthValue(value)).toBeCloseTo((integer + part) / den, 12);
      expect(Math.abs(lengthValue(value) - 1.37)).toBeLessThan(0.1);
    }
    expect(near).toEqual(farther.filter(({ value }) => Math.abs(lengthValue(value) - 1.37) < 0.01));
  });
});
