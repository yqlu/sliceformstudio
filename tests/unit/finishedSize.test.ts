import * as fc from 'fast-check';
import { expect, test } from 'vitest';
import { defined } from '../../src/core/brand.ts';
import { toRadians } from '../../src/core/geometry/numeric.ts';
import type { Polygon } from '../../src/core/geometry/polygon.ts';
import { type Design, EMPTY_DESIGN } from '../../src/core/model/design.ts';
import { finishedSize, smallestBox } from '../../src/core/trace/finishedSize.ts';
import { traceDesign } from '../../src/core/trace/traceDesign.ts';
import { openExact } from '../support/compare.ts';
import { recordedScenario } from '../support/recordings.ts';
import { asOtherNet } from '../support/surfaces.ts';
import { openStored, traceAll } from '../support/trace.ts';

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

test.each([0, 17, 45, 90, 133.7])('a piece of 40 x 25 px that is turned by %d°', (degrees) => {
  const size = smallestBox(rectangle(40, 25, degrees));
  expect(size?.length).toBeCloseTo(40, 9);
  expect(size?.width).toBeCloseTo(25, 9);
});

test.each([0, 45, 90, 133.7])('points on a line that is turned by %d°', (degrees) => {
  const line = [30, 0, 40, 10].map((x) => ({ x, y: 0 }));
  expect(smallestBox(turned(line, degrees))).toEqual({ length: expect.closeTo(40, 9), width: 0 });
});

test('nothing has no size', () => {
  expect(smallestBox([])).toBeNull();
  expect(finishedSize(EMPTY_DESIGN, [])).toBeNull();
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
      const size = defined(smallestBox(points) ?? undefined, 'size');
      const smallest = smallestArea(points);
      const area = size.length * size.width;
      expect(size.length).toBeGreaterThanOrEqual(size.width);
      // The right angle can be up to 0.05° beside those that were tried.
      expect(area).toBeLessThanOrEqual(smallest + 1e-6);
      expect(area).toBeGreaterThanOrEqual(smallest - 0.001 * (size.length ** 2 + size.width ** 2));
    }),
  );
});

test('Festival is measured straight, though its first tile is turned', () => {
  const design = openExact('gallery/festival');
  const size = finishedSize(design, traceDesign(design));
  // As wide as it is on the canvas. Along the axes of the group, which are at 45°, it would be 834 px.
  expect(size?.length).toBeCloseTo(642.5, 1);
  expect(size?.width).toBeCloseTo(642.5, 1);
});

test('several groups are pieces of their own, and links make a net of one', () => {
  const sizeOf = (design: Design) => finishedSize(design, traceDesign(design));
  const [labyrinth, rampart] = ['old/labyrinth_two_groups', 'gallery/rampart'].map(openExact);
  if (!labyrinth || !rampart) throw new Error('Missing');
  const pieces = labyrinth.groups.map((group) => sizeOf({ ...labyrinth, groups: [group] }));
  const largest = pieces.toSorted((a, b) => (b?.length ?? 0) - (a?.length ?? 0))[0];
  expect(sizeOf(labyrinth)).toEqual({ ...largest, isOneOfSeveral: true });
  expect(largest).toMatchObject({ isOneOfSeveral: false, isLinked: false });

  expect(sizeOf(rampart)).toMatchObject({ isOneOfSeveral: false, isLinked: true });
  // Wherever its parts lie on the canvas, each of them counts by itself.
  const net = asOtherNet(rampart);
  const size = sizeOf(net);
  expect(size).toMatchObject({ isOneOfSeveral: true, isLinked: true });
  expect(size?.length).toBeLessThan(sizeOf(rampart)?.length ?? 0);
});

test('it is measured from paper to paper, however wide strips are drawn', () => {
  const { designs } = recordedScenario<{
    readonly designs: readonly { readonly name: string; readonly input: string }[];
  }>('over-under');
  const three = defined(
    designs.find(({ name }) => name === 'threeThroughOnePoint'),
    'design',
  );
  const { design, storedStrands } = openStored(three.input);
  const traced = traceAll(design, storedStrands);
  const [strip] = defined(traced[0], 'group').strips;
  const length = defined(strip, 'strip')
    .lengths.flat()
    .reduce((sum, part) => sum + part, 0);
  // They cross in their middle, at 60°.
  expect(finishedSize(design, traced)).toMatchObject({
    length: expect.closeTo(length, 2),
    width: expect.closeTo(length * Math.sin(toRadians(60)), 2),
  });
});
