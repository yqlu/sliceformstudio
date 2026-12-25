// old/irregular_v02 is a real tiling that didn't snap together. Eight pairs of edges in its large group had to be joined
// where they were, and four are 2 to 3.5 px apart and not joined at all. This shows that other sizes for three of its
// tiles make it fit. They were typed with rounded numbers, and two sides of the heptagon are 0.35 px too long.
import { expect, test } from 'vitest';
import { defined, type TileId } from '../../src/core/brand.ts';
import { closingLengths } from '../../src/core/exact/closing.ts';
import { ringOf } from '../../src/core/exact/cyclotomicRing.ts';
import {
  exactLength,
  lengthFromVector,
  lengthValue,
  lengthVector,
  UNIT,
} from '../../src/core/exact/length.ts';
import { type ExactLength, piFraction } from '../../src/core/exact/ring.ts';
import { bestFit } from '../../src/core/geometry/fit.ts';
import { apply } from '../../src/core/geometry/space.ts';
import type { Design, Join } from '../../src/core/model/design.ts';
import { edgeKey, indexDesign } from '../../src/core/model/designIndex.ts';
import { headingsOf, type KnownShape } from '../../src/core/model/exactShape.ts';
import { shapeVertices } from '../../src/core/model/shape.ts';
import { validateDesign } from '../../src/core/model/validate.ts';
import { groupAt, rebuild } from '../support/commands.ts';
import { idSource, openCorpus, openExact } from '../support/compare.ts';
import { sizeOf } from '../support/exact.ts';

const SIZE = sizeOf(120);
const RING = ringOf(SIZE.order);
const angles = (...degrees: readonly number[]) => degrees.map((angle) => piFraction(2 * angle, 360));
const exact = (corners: ReturnType<typeof angles>, lengths: readonly ExactLength[]): KnownShape => ({
  kind: 'exact',
  angles: corners,
  lengths,
});
/** Where some sides of an outline lead to together. */
const along = (corners: ReturnType<typeof angles>, sides: readonly (readonly [number, ExactLength])[]) =>
  sides
    .map(([side, length]) =>
      RING.rotate(lengthVector(length, SIZE), defined(headingsOf(corners, SIZE)[side], 'heading')),
    )
    .reduce((a, b) => RING.add(a, b));

/** By their place in the palette. The angles are the typed ones, rounded to half degrees. */
function shapesThatFit(): ReadonlyMap<number, KnownShape> {
  const pentagon = angles(105, 105, 106.5, 117, 106.5);
  const heptagon = angles(135, 135, 121.5, 133.5, 120, 133.5, 121.5);
  // The two sides of the pentagon that are not 1 have to close it.
  const base = along(pentagon, [
    [0, UNIT],
    [1, UNIT],
    [4, UNIT],
  ]);
  const roof = headingsOf(pentagon, SIZE).slice(2, 4);
  const y = defined(closingLengths(base, roof, SIZE)?.[0], 'side of the pentagon');
  // The heptagon has two of those and three of another length, which together lead 1 + √2 times as far as each of them.
  const rest = along(heptagon, [
    [2, y],
    [3, UNIT],
    [4, UNIT],
    [5, y],
  ]);
  const oneOverThat = lengthVector(exactLength(-1, [{ coeff: 1, angle: piFraction(1, 4) }]), SIZE);
  const back = RING.times(RING.multiply(rest, oneOverThat), -1);
  const x = defined(lengthFromVector(back, SIZE), 'side of the heptagon');
  return new Map([
    [2, exact(pentagon, [UNIT, UNIT, y, y, UNIT])],
    [5, exact(heptagon, [x, x, y, UNIT, UNIT, y, x])],
    [6, exact(angles(90, 90, 90, 90), [x, x, x, x])],
  ]);
}

test('a real tiling that failed to snap fits exactly with other shapes for three of its tiles', () => {
  const file = openCorpus('old/irregular_v02').design;
  const { palette, groups } = openExact('old/irregular_v02');
  const [group] = groups;
  if (group?.kind !== 'measured') throw new Error('Expected a measured group');
  const shapes = shapesThatFit();
  const [x, y] = [shapes.get(6), shapes.get(2)].map((shape) =>
    lengthValue(defined(shape?.kind === 'exact' ? shape.lengths[2] : null, 'side')),
  );
  // In the file they are 0.896534 and 0.89.
  expect(x).toBeCloseTo(0.889551, 6);
  expect(y).toBeCloseTo(0.889964, 6);

  // Its tiles, joined one by one at the edges that are joined in the file as planar.
  const design: Design = {
    ...file,
    palette: palette.map((def, i) => ({ ...def, shape: shapes.get(i) ?? def.shape })),
    groups: [{ ...group, nonPlanarJoins: [] }],
  };
  const { design: built, copies } = rebuild(design, idSource('new'));
  expect(validateDesign(built)).toEqual([]);
  expect(built.groups).toMatchObject([{ kind: 'exact', ring: { order: 120, denominator: 1 } }]);
  const index = indexDesign(built);
  const copyOf = (tile: TileId) => defined(copies.get(tile), 'copy');
  const isJoined = ({ a, b }: Join) => {
    const partner = index.partner({ ...a, tile: copyOf(a.tile) })?.edge;
    return partner !== undefined && edgeKey(partner) === edgeKey({ ...b, tile: copyOf(b.tile) });
  };
  expect(group.planarJoins).toHaveLength(144);
  expect(group.nonPlanarJoins).toHaveLength(8);
  expect([...group.planarJoins, ...group.nonPlanarJoins].filter((join) => !isJoined(join))).toEqual([]);
  // And the four that were missing.
  expect(index.joins(groupAt(built, 0))).toHaveLength(144 + 8 + 4);

  // Someone would see it: the heptagon that moves the most does so by 0.8 mm on paper.
  const before = indexDesign(file);
  const tiles = before.tiles(group.id);
  const inFile = tiles.flatMap(({ def, toGroup }) =>
    shapeVertices(def.shape).map((vertex) => apply(toGroup, vertex)),
  );
  const now = tiles.flatMap(({ id }) => {
    const { def, toGroup } = index.tile(copyOf(id));
    return shapeVertices(def.shape).map((vertex) => apply(toGroup, vertex));
  });
  const { farthest } = bestFit(now, inFile);
  expect(farthest).toBeCloseTo(2.75, 1);
});
