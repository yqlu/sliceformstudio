// Light asks this millions of times, so it looks in a grid. Going through all walls has to find the same.
import * as fc from 'fast-check';
import { expect, test } from 'vitest';
import { defined } from '../../src/core/brand.ts';
import type { Panel } from '../../src/core/paper/paperModel.ts';
import { Walls } from '../../src/core/paper/walls.ts';

const REACH = 150;
const place = fc.record({ x: fc.integer({ min: -100, max: 100 }), y: fc.integer({ min: -60, max: 60 }) });
/** Walls and rays are never parallel. Whether such a ray finds something is only up to rounding. */
const degrees = fc.nat(359);
const turn = degrees.map((angle) => ((angle + 0.43) * Math.PI) / 180);
const panel = fc
  .tuple(place, degrees, fc.integer({ min: 1, max: 160 }))
  .map(([{ x, y }, angle, length]): Panel => {
    const [dx, dy] = [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)];
    return { x1: x, y1: y, dx, dy, length, from: 0, first: 0, last: 1 };
  });
/** The numbers in a row are the kinds of the walls. */
const kindsOf = fc.array(fc.nat(1), { minLength: 40, maxLength: 40 });
const panels = fc.array(panel, { minLength: 1, maxLength: 40, size: 'max' });

/** Light is only looked for right beside the paper: at a wall, and a bit in front of it. */
const besideWall = fc.record({ wall: fc.nat(39), share: fc.integer({ min: 1, max: 99 }) });
function placeAt(all: readonly Panel[], { wall, share }: { readonly wall: number; readonly share: number }) {
  const own = wall % all.length;
  const { x1, y1, dx, dy, length } = defined(all[own], 'wall');
  const along = (length * share) / 100;
  return { own, x: x1 + dx * along - 0.23 * dy, y: y1 + dy * along + 0.23 * dx };
}

/** How far away a wall is in a direction, or null if it isn't there. */
function distanceTo({ x1, y1, dx, dy, length }: Panel, x: number, y: number, rx: number, ry: number) {
  const turned = rx * dy - ry * dx;
  const [ox, oy] = [x1 - x, y1 - y];
  const [far, along] = [(ox * dy - oy * dx) / turned, (ox * ry - oy * rx) / turned];
  return far > 0 && along >= 0 && along <= length ? far : null;
}

test('the next wall in a direction is the nearest one that is there', async () => {
  await fc.assert(
    fc.property(panels, besideWall, turn, (all, beside, angle) => {
      const { own, x, y } = placeAt(all, beside);
      const [rx, ry] = [Math.cos(angle), Math.sin(angle)];
      const walls = new Walls(all, REACH);
      const wanted = all
        .flatMap((one, i) => {
          const far = i === own ? null : distanceTo(one, x, y, rx, ry);
          return far !== null && far < REACH ? [{ i, far }] : [];
        })
        .sort((a, b) => a.far - b.far)[0];
      const found = walls.next(x, y, rx, ry, own);
      if (!wanted) {
        expect(found).toBe(-1);
        return;
      }
      expect(walls.far).toBeCloseTo(Math.max(0.05, wanted.far), 6);
      const { x1 = 0, y1 = 0, dx = 0, dy = 0 } = all[found] ?? {};
      // Where it says that it hits the wall
      expect(x1 + dx * walls.along).toBeCloseTo(x + rx * wanted.far, 5);
      expect(y1 + dy * walls.along).toBeCloseTo(y + ry * wanted.far, 5);
    }),
    { numRuns: 1000 },
  );
});

test('it can look for walls of one kind only, and for all of those in a direction', async () => {
  await fc.assert(
    fc.property(panels, besideWall, turn, kindsOf, (all, beside, angle, those) => {
      const { x, y } = placeAt(all, beside);
      const kinds = Uint8Array.from(all, (_, i) => those[i] ?? 0);
      const [rx, ry] = [Math.cos(angle), Math.sin(angle)];
      const walls = new Walls(all, REACH);
      walls.mark(kinds, REACH);
      const wanted = all.flatMap((one, i) => {
        const far = kinds[i] ? distanceTo(one, x, y, rx, ry) : null;
        return far !== null && far < REACH ? [i] : [];
      });
      const nearest = Math.min(
        ...all.flatMap((one, i) => (kinds[i] ? (distanceTo(one, x, y, rx, ry) ?? []) : [])),
      );
      const found = walls.next(x, y, rx, ry, -1, kinds, 1);
      expect(found >= 0).toBe(wanted.length > 0);
      if (found >= 0) expect(walls.far).toBeCloseTo(Math.max(0.05, nearest), 6);
      if (!walls.isNear(x, y)) {
        expect(wanted).toEqual([]);
        return;
      }
      expect(walls.above(x, y, rx, ry)).toBe(wanted.length);
      expect([...walls.panels].sort((a, b) => a - b)).toEqual(wanted);
    }),
    { numRuns: 1000 },
  );
});
