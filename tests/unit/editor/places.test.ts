import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { defined } from '../../../src/core/brand.ts';
import { apply, compose, rotation, translation } from '../../../src/core/geometry/space.ts';
import { distance } from '../../../src/core/geometry/vector.ts';
import type { Design, Group } from '../../../src/core/model/design.ts';
import { indexDesign } from '../../../src/core/model/designIndex.ts';
import { shapeVertices } from '../../../src/core/model/shape.ts';
import { freePlace } from '../../../src/editor/canvas/freePlace.ts';
import { sceneOf } from '../../../src/editor/canvas/scene.ts';
import { turnGroup } from '../../../src/editor/canvas/turnGroup.ts';
import { boxAround } from '../../../src/editor/drawing/box.ts';
import { groupAt } from '../../support/commands.ts';
import { openExact } from '../../support/compare.ts';
import { largeStrata } from '../../support/largeDesign.ts';

describe('a free place', () => {
  const scene = sceneOf(openExact('gallery/girih_ii'));
  const coordinate = fc.double({ min: -1500, max: 1500, noNaN: true });

  test('touches no tile, and is the wanted one if that is free', async () => {
    await fc.assert(
      fc.property(coordinate, coordinate, fc.integer({ min: 10, max: 200 }), (x, y, radius) => {
        const isFree = (at: { x: number; y: number }) =>
          scene.tiles.every((tile) => distance(tile.middle, at) >= tile.radius + radius);
        const place = freePlace(scene, { x, y }, radius);
        expect(isFree(place)).toBe(true);
        const roomy = scene.tiles.every(
          (tile) => distance(tile.middle, { x, y }) > tile.radius + radius + 20,
        );
        if (roomy) expect(place).toEqual({ x, y });
      }),
      { seed: 20150729, numRuns: 100 },
    );
  });

  test('is found quickly in the middle of 1,160 tiles', () => {
    const large = sceneOf(largeStrata());
    const box = defined(boxAround(large.tiles.map(({ middle }) => middle)), 'box');
    const middle = { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 };
    const start = performance.now();
    freePlace(large, middle, 80);
    expect(performance.now() - start).toBeLessThan(200);
  });

  test.each([100_000, 30])('is found as quickly beside a tile of a huge radius, for one of %d', (radius) => {
    const middle = { x: 0, y: 0 };
    const huge = { ...defined(scene.tiles[0], 'tile'), middle, radius: 100_000 };
    const start = performance.now();
    const place = freePlace({ ...scene, tiles: [huge] }, middle, radius);
    expect(performance.now() - start).toBeLessThan(200);
    expect(distance(place, middle)).toBeGreaterThan(huge.radius + radius);
    expect(distance(place, middle)).toBeLessThan(1.2 * (huge.radius + radius));
  });
});

describe('turning a group', () => {
  const design = openExact('old/8s_and_16s_two_groups');
  const cornersOf = (changed: Design, id: Group['id']) => {
    const index = indexDesign(changed);
    return index
      .tiles(id)
      .flatMap((tile) => shapeVertices(tile.def.shape).map((corner) => apply(index.toCanvas(tile), corner)));
  };
  const moved = (group: Group, toCanvas: Group['toCanvas']): Design => ({
    ...design,
    groups: design.groups.map((other) => (other === group ? { ...other, toCanvas } : other)),
  });

  test('is around the middle of the box that was around it before it was ever turned', () => {
    for (const [g, group] of design.groups.entries()) {
      const id = groupAt(design, g);
      // As if it had been turned before.
      const straight = moved(group, translation(300, -40));
      const { left, right, top, bottom } = defined(boxAround(cornersOf(straight, id)), 'box');
      const { pivot } = turnGroup(indexDesign(straight), id);
      expect(pivot.x).toBeCloseTo((left + right) / 2);
      expect(pivot.y).toBeCloseTo((top + bottom) / 2);
      const turned = moved(group, turnGroup(indexDesign(straight), id).by(1.1));
      const again = turnGroup(indexDesign(turned), id);
      expect(distance(again.pivot, pivot)).toBeLessThan(1e-9);
    }
  });

  test('keeps all distances from that point and turns clockwise', () => {
    const group = defined(design.groups[1], 'group');
    const start = moved(group, compose(translation<'canvas'>(5, 70), rotation<'group', 'canvas'>(0.8)));
    const { pivot, by } = turnGroup(indexDesign(start), group.id);
    const after = moved(group, by(Math.PI / 2));
    const [before, now] = [cornersOf(start, group.id), cornersOf(after, group.id)];
    for (const [i, { x, y }] of before.entries()) {
      const corner = defined(now[i], 'corner');
      expect(corner.x).toBeCloseTo(pivot.x - (y - pivot.y));
      expect(corner.y).toBeCloseTo(pivot.y + (x - pivot.x));
    }
  });
});
