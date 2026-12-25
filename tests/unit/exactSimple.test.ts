import { describe, expect, test } from 'vitest';
import { lengthValue } from '../../src/core/exact/length.ts';
import { simpleLengths } from '../../src/core/exact/simpleLengths.ts';

/** Those that are this close to a number, without repeating any. */
const within = (off: number, length: number, order: number): readonly string[] => {
  const close = simpleLengths(length, order).filter(
    ({ value }) => Math.abs(lengthValue(value) - length) < off,
  );
  return [...new Set(close.map(({ value }) => lengthValue(value).toFixed(6)))].sort();
};

describe('the simple lengths near a number', () => {
  test('are fractions, and multiples of the cosines that tiles have', () => {
    expect(within(0.001, 1.618, 1)).toEqual(['1.618034']);
    expect(within(0.001, 2.414, 1)).toEqual(['2.414214']);
    expect(within(0.001, 0.866, 1)).toEqual(['0.866025']);
    expect(within(0.001, 0.333, 1)).toEqual(['0.333333']);
    expect(within(1e-9, 1.23456, 1)).toEqual([]);
  });

  test('go with the angles of the tile, if those have cosines of their own', () => {
    // 2cos 67.5 degrees, in tiles with eighths of 180 degrees.
    expect(within(0.0001, 0.76537, 8)).toEqual(['0.765367']);
    expect(within(0.0001, 0.76537, 5)).toEqual([]);
  });

  test('are written the way that they are described', () => {
    for (const { value, integer, den, cosine } of simpleLengths(1.37, 7)) {
      const sum =
        integer + (cosine ? cosine.coeff * 2 * Math.cos((Math.PI * cosine.angle.num) / cosine.angle.den) : 0);
      expect(lengthValue(value)).toBeCloseTo(sum / den, 12);
      expect(Math.abs(lengthValue(value) - 1.37)).toBeLessThanOrEqual(0.5 / den + 1e-12);
    }
  });
});
