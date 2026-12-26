import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { overlap } from '../../src/core/geometry/overlap.ts';
import { contains, type Polygon } from '../../src/core/geometry/polygon.ts';
import { apply, compose, rotation, translation } from '../../src/core/geometry/space.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import { shapeVertices } from '../../src/core/model/shape.ts';
import { layersOf } from '../../src/editor/drawing/layers.ts';
import { pictureOf } from '../../src/editor/files/picture.ts';
import { corpusText, DESIGNS } from '../support/recordings.ts';
import { openSaved } from '../support/savedFile.ts';

type Tile = Polygon<'group'>;
const put = (points: Polygon<'tile'>, x = 0, y = 0, turn = 0): Tile => {
  const toGroup = compose(translation<'group'>(x, y), rotation<'tile', 'group'>((turn * Math.PI) / 180));
  return points.map((point) => apply(toGroup, point));
};
const regular = (sides: number) => shapeVertices({ kind: 'regular', sides });
const SQUARE = regular(4);
/** Like the filler between four octagons that were pulled apart: narrow in the middle. */
const BOW_TIE = [
  { x: -40, y: -30 },
  { x: 0, y: -8 },
  { x: 40, y: -30 },
  { x: 40, y: 30 },
  { x: 0, y: 8 },
  { x: -40, y: 30 },
];

describe('two tiles', () => {
  test.each<[string, Tile, Tile]>([
    ['side by side', put(SQUARE), put(SQUARE, 50)],
    ['side by side with a rounding error', put(SQUARE), put(SQUARE, 49.3, 0.4, 0.3)],
    ['that share a part of an edge', put(SQUARE), put(SQUARE, 50, 20)],
    ['that share a corner', put(SQUARE), put(SQUARE, 50, 50)],
    ['far apart', put(SQUARE), put(SQUARE, 500)],
    [
      'one in the waist of the other',
      put(BOW_TIE),
      put([
        { x: 0, y: -10 },
        { x: -15, y: -40 },
        { x: 15, y: -40 },
      ]),
    ],
  ])('%s don’t overlap', (_, a, b) => {
    expect(overlap(a, b)).toBe(false);
    expect(overlap(b, a)).toBe(false);
  });

  test.each<[string, Tile, Tile]>([
    ['a little', put(SQUARE), put(SQUARE, 45, 10)],
    ['in the same place', put(SQUARE), put(SQUARE)],
    ['like a star, with no corner in the other', put(SQUARE), put(SQUARE, 0, 0, 45)],
    ['one inside the other', put(regular(12)), put(regular(3))],
    ['like a cross', put(BOW_TIE), put(BOW_TIE, 0, 0, 90)],
    ['on the same side of an edge', put(SQUARE), put(regular(3), 0, 25 - (50 * Math.sqrt(3)) / 6)],
  ])('%s overlap', (_, a, b) => {
    expect(overlap(a, b)).toBe(true);
    expect(overlap(b, a)).toBe(true);
  });

  test('overlap if and only if a point is well inside of both', async () => {
    const place = fc.tuple(
      fc.constantFrom(regular(3), SQUARE, regular(7), BOW_TIE),
      fc.double({ min: -70, max: 70, noNaN: true }),
      fc.double({ min: -70, max: 70, noNaN: true }),
      fc.double({ min: 0, max: 360, noNaN: true }),
    );
    await fc.assert(
      fc.property(place, place, (one, other) => {
        const [a, b] = [put(...one), put(...other)];
        let shared = 0;
        for (let x = -130; x <= 130; x += 2)
          for (let y = -130; y <= 130; y += 2) if (contains(a, { x, y }) && contains(b, { x, y })) shared++;
        // px². In between, either answer is fine.
        if (shared * 4 > 250) expect(overlap(a, b)).toBe(true);
        if (shared === 0) expect(overlap(a, b)).toBe(false);
      }),
      { seed: 20150729, numRuns: 400 },
    );
  });
});

describe('layers', () => {
  test('a tile is above all earlier ones that it overlaps, and only then', () => {
    const row = [put(SQUARE), put(SQUARE, 200), put(SQUARE, 30, 30), put(SQUARE, 50), put(SQUARE, 60, 60)];
    expect(layersOf(row)).toEqual([0, 0, 1, 2, 2]);
    expect(layersOf([])).toEqual([]);
  });

  test('no group of the corpus needs more than one', () => {
    for (const name of DESIGNS) {
      const design = openSaved(corpusText(name));
      const index = indexDesign(design);
      for (const { id } of design.groups) {
        const outlines = index
          .tiles(id)
          .map(({ def, toGroup }) => shapeVertices(def.shape).map((corner) => apply(toGroup, corner)));
        expect(new Set(layersOf(outlines)), name).toEqual(new Set([0]));
      }
    }
  });

  test('a picture draws each layer by itself', () => {
    // Some of its groups lie on top of each other.
    const picture = pictureOf(openSaved(corpusText('old/irregular_v02'))) ?? '';
    // Tiles, their strands, and then their edges.
    expect(picture.match(/href="#t\d" \w+|<g /g)).toEqual([
      'href="#t0" fill',
      '<g ',
      'href="#t0" stroke',
      'href="#t1" fill',
      '<g ',
      'href="#t1" stroke',
    ]);
  });
});
