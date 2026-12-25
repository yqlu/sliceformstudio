import * as fc from 'fast-check';
import { expect, test } from 'vitest';
import {
  type Affine,
  apply,
  compose,
  type Point,
  rotation,
  translation,
} from '../../../src/core/geometry/space.ts';
import { distance } from '../../../src/core/geometry/vector.ts';
import { pathTo } from '../../../src/editor/canvas/motion.ts';

const number = (max: number) => fc.double({ min: -max, max, noNaN: true });
const anywhere = fc
  .tuple(number(500), number(500), number(Math.PI))
  .map(([x, y, angle]) => ({ x, y, angle }));
const placeAt = <S extends 'group' | 'canvas'>({ x, y, angle }: { x: number; y: number; angle: number }) =>
  compose(translation<'canvas'>(x, y), rotation<S, 'canvas'>(angle));
const near = (a: Point<'canvas'>, b: Point<'canvas'>) => expect(distance(a, b)).toBeLessThan(1e-6);

test('a group comes to its goal as a solid piece, with the anchor on a straight line', async () => {
  await fc.assert(
    fc.property(anywhere, anywhere, number(300), number(300), (end, detour, x, y) => {
      const goal: Affine<'group', 'canvas'> = placeAt<'group'>(end);
      const away: Affine<'canvas', 'canvas'> = placeAt<'canvas'>(detour);
      const anchor = { x, y };
      const path = pathTo(goal, away, anchor);
      const corners: readonly Point<'group'>[] = [
        { x: 0, y: 0 },
        { x: 50, y: 0 },
        { x: 20, y: 70 },
      ];
      for (const corner of corners) {
        near(apply(path(0), corner), apply(away, apply(goal, corner)));
        near(apply(path(1), corner), apply(goal, corner));
      }
      const from = apply(away, anchor);
      // The anchor in the group's own coordinates, by way of its goal.
      for (const progress of [0.2, 0.5, 0.9]) {
        const at = path(progress);
        expect(at.a * at.d - at.b * at.c).toBeCloseTo(1, 9);
        expect(Math.hypot(at.a, at.b)).toBeCloseTo(1, 9);
        const onLine = { x: from.x + (x - from.x) * progress, y: from.y + (y - from.y) * progress };
        const { a, b, c, d, e, f } = goal;
        const own = { x: a * (x - e) + b * (y - f), y: c * (x - e) + d * (y - f) };
        near(apply(at, own), onLine);
      }
    }),
    { seed: 20150729, numRuns: 300 },
  );
});
