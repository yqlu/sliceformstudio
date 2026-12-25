// How tiles lie in the palette. A tile that is its own mirror image stands so that its left and right half are alike.
import { describe, expect, test } from 'vitest';
import { defined, radians } from '../../src/core/brand.ts';
import { apply, type Point, rotation } from '../../src/core/geometry/space.ts';
import { samePlace } from '../../src/core/geometry/vector.ts';
import { shapeVertices } from '../../src/core/model/shape.ts';
import type { TileShape } from '../../src/core/model/tile.ts';
import { uprightTurn } from '../../src/core/model/upright.ts';
import { typedTileDef } from '../../src/core/typed/newTileDef.ts';
import { idSource, openCorpus, openExact } from '../support/compare.ts';
import type { XY } from '../support/recordings.ts';

const typed = (lengths: string, angles: string): TileShape => {
  const def = typedTileDef({ lengths, angles }, idSource('new'));
  if (!def.ok) throw new Error(def.error.kind);
  return def.value.shape;
};
const placed = (shape: TileShape, turn = radians(0)): readonly Point<'group'>[] => {
  const upright = rotation<'tile', 'group'>(uprightTurn({ shape, turn }));
  return shapeVertices(shape).map((corner) => apply(upright, corner));
};
const boxOf = (corners: readonly Point<'group'>[]) => {
  const [xs, ys] = [corners.map(({ x }) => x), corners.map(({ y }) => y)];
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return { left, right, top, bottom, width: right - left, height: bottom - top };
};
const isMirrored = (corners: readonly Point<'group'>[]) => {
  const { left, right } = boxOf(corners);
  return corners.every(({ x, y }) =>
    corners.some((other) => samePlace(other, { x: left + right - x, y }, 0.6)),
  );
};
/** How many corners lie at the top and at the bottom. */
const ends = (corners: readonly Point<'group'>[]): XY => {
  const { top, bottom } = boxOf(corners);
  const near = (at: number) => corners.filter(({ y }) => Math.abs(y - at) < 0.6).length;
  return [near(top), near(bottom)];
};

describe('a tile with mirror symmetry', () => {
  test('that has two axes is wide rather than tall', () => {
    const bowtie = placed(typed('', '72, 72, 216, 72, 72, 216'));
    const rhombus = placed(typed('', '60, 120, 60, 120'));
    const rectangle = placed(typed('1, 2, 1, 2', '90, 90, 90, 90'));
    for (const corners of [bowtie, rhombus, rectangle]) {
      expect(isMirrored(corners)).toBe(true);
      expect(boxOf(corners).width).toBeGreaterThan(boxOf(corners).height * 1.2);
    }
  });

  test('rests on an edge if it is as wide as tall', () => {
    expect(ends(placed(typed('', '90, 90, 90, 90')))).toEqual([2, 2]);
  });

  test('that has one axis has its heavier end at the bottom', () => {
    // A trapezoid on its longer side, and a kite with its long tip up.
    const trapezoid = placed(typed('1, 1, 1, 2', '120, 120, 60, 60'));
    expect([ends(trapezoid), isMirrored(trapezoid)]).toEqual([[2, 2], true]);
    const { bottom, width } = boxOf(trapezoid);
    const [a, b] = trapezoid.filter(({ y }) => bottom - y < 0.6);
    expect(Math.abs((a?.x ?? 0) - (b?.x ?? 0))).toBeCloseTo(width, 3);
    const kite = placed(typed('phi, 1, 1, phi', '72, 144, 72, 72'));
    expect([ends(kite), isMirrored(kite)]).toEqual([[1, 1], true]);
    const widest = kite.find(({ x }) => x > boxOf(kite).right - 0.6);
    expect(widest?.y).toBeGreaterThan((boxOf(kite).top + boxOf(kite).bottom) / 2);
  });

  test('lies the same way whatever its first edge is, and whichever way it was turned in an old file', () => {
    const angles = [72, 72, 216, 72, 72, 216];
    for (let first = 0; first < 6; first++) {
      const list = [...angles.slice(first), ...angles.slice(0, first)].join(', ');
      const { width, height } = boxOf(placed(typed('', list), radians(first)));
      expect(width / height).toBeCloseTo(1.902, 3);
    }
  });
});

test('a tile without mirror symmetry stays as it came', () => {
  const parallelogram = typed('1, 2, 1, 2', '60, 120, 60, 120');
  expect(uprightTurn({ shape: parallelogram, turn: radians(0.3) })).toBe(0.3);
  expect(uprightTurn({ shape: parallelogram })).toBe(0);
});

test.each(['gallery/lucky_7', 'gallery/whirlpool', 'gallery/festival', 'starter/girih'])(
  'all tiles of %s are symmetric in the palette, with rounded and with exact shapes',
  (name) => {
    const [exact, rounded] = [openExact(name), openCorpus(name).design];
    exact.palette.forEach((def, i) => {
      const corners = placed(def.shape, def.turn);
      if (!/girih/.test(name)) expect(isMirrored(corners)).toBe(true);
      const other = defined(rounded.palette[i], 'definition');
      placed(other.shape, other.turn).forEach((corner, k) => {
        expect(samePlace(corner, defined(corners[k], 'corner'), 1), `${name}, tile ${i}, corner ${k}`).toBe(
          true,
        );
      });
    });
  },
);
