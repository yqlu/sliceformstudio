import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { defined } from '../../src/core/brand.ts';
import { cropSpots } from '../../src/core/crop/cropSpots.ts';
import {
  hasArea,
  isSamePicked,
  outlineOf,
  type Picked,
  throughOuterCenters,
  withMoved,
  withoutCorner,
  withPoint,
} from '../../src/core/crop/pick.ts';
import { isConvex } from '../../src/core/geometry/hull.ts';
import type { Point } from '../../src/core/geometry/space.ts';
import { distance } from '../../src/core/geometry/vector.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import { openExact } from '../support/compare.ts';
import { DESIGNS } from '../support/recordings.ts';

const at = (x: number, y: number): Point<'group'> => ({ x, y });
const SQUARE = [at(0, 0), at(0, 100), at(100, 100), at(100, 0)];
/** One after the other, as clicks do it. What changes nothing is no click. */
const pick = (points: Picked, before: Picked = []): Picked =>
  points.reduce((picked, point) => withPoint(picked, point) ?? picked, before);

/** Every group with a crop in all designs, with the places that can be picked. */
const cropped = DESIGNS.filter((name) => !name.startsWith('broken/')).flatMap((name) => {
  const design = openExact(name);
  const index = indexDesign(design);
  return design.groups.flatMap(({ id, crop }) =>
    crop ? [{ name, index, id, corners: crop.corners, spots: cropSpots(index, id) }] : [],
  );
});

test('every real crop can be picked, in any order', () => {
  // Ten in the linked gallery and three others. The rest are copies of those.
  expect(cropped.filter(({ name }) => !/_(colored|buggy)$/.test(name))).toHaveLength(13);
  for (const { name, corners, spots } of cropped) {
    const places = corners.map((corner) =>
      defined(
        spots.find((spot) => distance(spot.at, corner) < 0.01),
        `spot in ${name}`,
      ),
    );
    fc.assert(
      fc.property(fc.shuffledSubarray(places, { minLength: places.length }), (order) => {
        const picked = pick(order.map((spot) => spot.at));
        expect(isConvex(picked)).toBe(true);
        expect(isSamePicked(picked, corners), name).toBe(true);
      }),
      { numRuns: 20 },
    );
  }
});

test('what lies on the outline or inside changes nothing, so it is never offered', () => {
  for (const { corners, spots } of cropped) {
    const offered = spots.filter((spot) => withPoint(corners, spot.at));
    for (const spot of offered) {
      const more = defined(withPoint(corners, spot.at) ?? undefined, 'picked');
      expect(isSamePicked(more, corners)).toBe(false);
      expect(more).toContain(spot.at);
    }
  }
  for (const [x, y] of [
    [50, 50],
    [50, 0],
    [0, 0],
    // Rounding, or tiles that only nearly fit.
    [50, -0.5],
  ] as const) {
    expect(withPoint(SQUARE, at(x, y))).toBeNull();
  }
});

test('the crop goes through the outer centers in most of the cropped designs of the gallery', () => {
  const linked = ['cathedral', 'festival', 'fireworks', 'foliage', 'girih_i', 'hibiscus', 'lucky_7'];
  for (const { name, index, id, corners } of cropped) {
    const isUsual =
      linked.some((usual) => name.startsWith(`gallery/${usual}`) || name === `extra/${usual}_colored`) ||
      name === 'old/garden_cropped_v02';
    const picked = defined(throughOuterCenters(index, id) ?? undefined, 'picked');
    expect(isSamePicked(picked, corners), name).toBe(isUsual);
  }
});

test('there are no outer centers to go through if all are on one line', () => {
  const { index, id } = defined(cropped[0], 'design');
  expect(throughOuterCenters(index, id)).not.toBeNull();
  const design = openExact('starter/squares');
  const [group] = design.groups;
  const row = {
    ...design,
    groups: [{ ...defined(group, 'group'), tiles: defined(group, 'group').tiles.slice(0, 1) }],
  };
  expect(throughOuterCenters(indexDesign(row as typeof design), defined(group, 'group').id)).toBeNull();
});

describe('fewer than three points', () => {
  test('are a point and then a line, which grows at its ends', () => {
    expect(pick([at(0, 0)])).toEqual([at(0, 0)]);
    expect(withPoint([at(0, 0)], at(0.5, 0))).toBeNull();
    const line = pick([at(0, 0), at(100, 0)]);
    expect(line).toHaveLength(2);
    expect(withPoint(line, at(50, 0))).toBeNull();
    expect(pick([at(150, 0)], line)).toHaveLength(2);
    expect(isSamePicked(pick([at(150, 0)], line), [at(0, 0), at(150, 0)])).toBe(true);
    expect(hasArea(pick([at(50, 40)], line))).toBe(true);
  });

  test('are left when a triangle loses a corner', () => {
    const [a, b, c] = SQUARE.map((corner) => corner);
    const triangle = pick([defined(a, 'corner'), defined(b, 'corner'), defined(c, 'corner')]);
    const line = withoutCorner(triangle, defined(triangle[0], 'corner'));
    expect(line).toHaveLength(2);
    expect(withoutCorner(line, defined(line[0], 'corner'))).toHaveLength(1);
    expect(withoutCorner(line.slice(1), defined(line[1], 'corner'))).toEqual([]);
  });
});

describe('a corner', () => {
  const corner = at(100, 100);
  const square = pick([at(0, 0), at(0, 100), at(100, 0), corner]);

  test('is gone from the outline, and nothing else is', () => {
    expect(isSamePicked(withoutCorner(square, corner), [at(0, 0), at(0, 100), at(100, 0)])).toBe(true);
  });
  test('can go elsewhere', () => {
    const moved = withMoved(square, corner, at(150, 150));
    expect(isSamePicked(moved ?? [], [at(0, 0), at(0, 100), at(100, 0), at(150, 150)])).toBe(true);
  });
  test('is gone if it is let go inside of the others', () => {
    const moved = withMoved(square, corner, at(20, 20));
    expect(isSamePicked(moved ?? [], [at(0, 0), at(0, 100), at(100, 0)])).toBe(true);
  });
  test('stays if nothing would be left without it', () => {
    const triangle = pick([at(0, 0), at(0, 100), corner]);
    expect(withMoved(triangle, corner, at(0, 50))).toBeNull();
  });
  test('that a new point makes superfluous goes away, also if tiles only nearly fit', () => {
    expect(
      isSamePicked(outlineOf([...square, at(50.3, 100.4), at(200, 100)]), [
        at(0, 0),
        at(0, 100),
        at(100, 0),
        at(200, 100),
      ]),
    ).toBe(true);
  });
});
