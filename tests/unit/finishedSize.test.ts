import * as fc from 'fast-check';
import { expect, test } from 'vitest';
import { defined } from '../../src/core/brand.ts';
import { toRadians } from '../../src/core/geometry/numeric.ts';
import type { Polygon } from '../../src/core/geometry/polygon.ts';
import { finishedSize } from '../../src/core/trace/finishedSize.ts';
import { outlineStrips } from '../../src/core/trace/outline.ts';
import { traceDesign } from '../../src/core/trace/traceDesign.ts';
import { openExact } from '../support/compare.ts';

/** Turned by some degrees. */
const rectangle = (length: number, width: number, degrees = 0): Polygon<'group'> =>
  turned(
    [
      { x: 0, y: 0 },
      { x: length, y: 0 },
      { x: length, y: width },
      { x: 0, y: width },
    ],
    degrees,
  );

function turned(points: Polygon<'group'>, degrees: number): Polygon<'group'> {
  const [cos, sin] = [Math.cos(toRadians(degrees)), Math.sin(toRadians(degrees))];
  return points.map(({ x, y }) => ({ x: x * cos - y * sin, y: x * sin + y * cos }));
}

const sizeOf = (...polygons: readonly Polygon<'group'>[]) =>
  defined(finishedSize([polygons.map((polygon) => [polygon])]), 'size');

test.each([0, 17, 45, 90, 133.7])('a piece of 40 x 25 px that is turned by %d°', (degrees) => {
  const size = sizeOf(rectangle(40, 25, degrees));
  expect(size.length).toBeCloseTo(40, 9);
  expect(size.width).toBeCloseTo(25, 9);
});

test('the largest group counts', () => {
  const size = finishedSize([
    [[rectangle(100, 1)]],
    [[rectangle(30, 20)], [rectangle(20, 30)]],
    [],
    [[rectangle(10, 10)]],
  ]);
  expect(size).toEqual({ length: 30, width: 30 });
});

test('nothing has no size', () => {
  expect(finishedSize([])).toBeNull();
  expect(finishedSize([[]])).toBeNull();
  expect(finishedSize([[[]]])).toBeNull();
});

/** Tries out many directions. */
function smallestArea(points: Polygon<'group'>): number {
  const range = (values: readonly number[]) => Math.max(...values) - Math.min(...values);
  const areas = Array.from({ length: 900 }, (_, i) => {
    const there = turned(points, i / 10);
    return range(there.map(({ x }) => x)) * range(there.map(({ y }) => y));
  });
  return Math.min(...areas);
}

test('no box at any angle is smaller', () => {
  const place = fc.record({ x: fc.integer({ min: -50, max: 50 }), y: fc.integer({ min: -50, max: 50 }) });
  fc.assert(
    fc.property(fc.array(place, { minLength: 3, maxLength: 12 }), (points) => {
      const size = finishedSize([[[points]]]);
      const smallest = smallestArea(points);
      if (!size) return smallest < 0.5;
      const area = size.length * size.width;
      expect(size.length).toBeGreaterThanOrEqual(size.width);
      // The right angle can be up to 0.05° beside those that were tried.
      expect(area).toBeLessThanOrEqual(smallest + 1e-6);
      expect(area).toBeGreaterThan(smallest - 0.001 * (size.length ** 2 + size.width ** 2));
      return true;
    }),
  );
});

test('Festival is measured straight, though its first tile is turned', () => {
  const design = openExact('gallery/festival');
  const size = finishedSize(traceDesign(design).map((group) => outlineStrips(design, group)));
  // As wide as it is on the canvas. Along the axes of the group, which are at 45°, it would be 834 px.
  expect(size?.length).toBeCloseTo(644.4, 1);
  expect(size?.width).toBeCloseTo(644.4, 1);
});
