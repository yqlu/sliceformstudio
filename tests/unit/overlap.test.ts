import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { ontoEdge } from '../../src/core/geometry/fit.ts';
import { isSliver, overlap } from '../../src/core/geometry/overlap.ts';
import { contains, type Polygon, polygonEdges, signedArea } from '../../src/core/geometry/polygon.ts';
import { distanceToSegment } from '../../src/core/geometry/segment.ts';
import { apply, compose, type Point, rotation, translation } from '../../src/core/geometry/space.ts';
import { alongEdge, scale, subtract } from '../../src/core/geometry/vector.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import { shapeVertices } from '../../src/core/model/shape.ts';
import { APART, SIDE_BY_SIDE } from '../../src/core/tolerances.ts';
import { type TypedTile, typedTileDef } from '../../src/core/typed/newTileDef.ts';
import { layersOf } from '../../src/editor/drawing/layers.ts';
import { pictureOf } from '../../src/editor/files/picture.ts';
import { corpusText, DESIGNS } from '../support/recordings.ts';
import { openSaved } from '../support/savedFile.ts';

function mustType(typed: TypedTile) {
  const made = typedTileDef(typed, () => 'typed');
  if (!made.ok) throw new Error(JSON.stringify(made.error));
  return made.value.shape;
}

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

/** A point is this deep in a polygon. Negative outside of it. */
function depthIn(polygon: Tile, point: Point<'group'>): number {
  const far = Math.min(...polygonEdges(polygon).map((edge) => distanceToSegment(point, edge)));
  return contains(polygon, point) ? far : -far;
}
/** How deep the outline of one goes into the other, by looking every 0.2 px. */
const deepest = (a: Tile, b: Tile): number =>
  Math.max(
    ...polygonEdges(a).flatMap((edge) =>
      Array.from({ length: 501 }, (_, i) => depthIn(b, alongEdge(edge, i / 500))),
    ),
  );
const STAR = shapeVertices(mustType({ lengths: '', angles: '[60,200,60,220,60,200,60,220]' }));
const NARROW = shapeVertices(mustType({ lengths: '[2,1,2,1]', angles: '[176,4,176,4]' }));

describe('tiles that are put edge to edge', () => {
  test('overlap if an edge cuts off a corner, though no corner is well inside the other one', () => {
    // Its shortest way goes from a corner of the dodecagon to the next but one.
    const dodecagon = put(regular(12));
    const [from, between, to] = dodecagon;
    if (!from || !between || !to) throw new Error('A corner is missing');
    const away = scale(between, 1.6);
    const filler = [to, from, away];
    const tile = signedArea(filler) > 0 ? filler : filler.toReversed();
    expect(Math.max(...tile.map((corner) => depthIn(dodecagon, corner)))).toBeLessThan(0.01);
    expect(overlap(dodecagon, tile)).toBe(true);
    expect(overlap(tile, dodecagon)).toBe(true);
  });

  test('overlap if an edge goes from a shared corner across the next one', () => {
    // The hexagon shares an edge with the dodecagon. The one after that cuts 5 px off its next corner.
    const dodecagon = put(regular(12));
    const hexagon: Tile = [
      { x: 118, y: -63.1 },
      { x: 112.8, y: -13.3 },
      { x: 137.8, y: 30 },
      { x: 88.1, y: 24.7 },
      { x: 93.3, y: -25 },
      { x: 68.3, y: -68.3 },
    ];
    expect(deepest(dodecagon, hexagon)).toBeGreaterThan(4);
    expect(overlap(dodecagon, hexagon)).toBe(true);
    expect(overlap(hexagon, dodecagon)).toBe(true);
  });

  test('overlap if and only if the outline of one goes deep enough into the other', async () => {
    const shape = fc.constantFrom(regular(3), SQUARE, regular(5), regular(12), BOW_TIE, STAR, NARROW);
    const counts = { overlap: 0, touch: 0 };
    await fc.assert(
      fc.property(shape, shape, fc.nat(), fc.nat(), fc.boolean(), (one, two, n, m, isSlid) => {
        const a = put(one);
        const edges = polygonEdges(put(two));
        const [onto, from] = [polygonEdges(a)[n % a.length], edges[m % edges.length]];
        if (!onto || !from) throw new Error('An edge is missing');
        const placed = put(two).map((corner) => apply(ontoEdge<'group', 'group'>(onto, from), corner));
        // Corner to corner, if it is slid along the edge.
        const { x, y } = subtract(onto[1], onto[0]);
        const b = isSlid ? placed.map((corner) => ({ x: corner.x + x, y: corner.y + y })) : placed;
        const deep = Math.max(deepest(a, b), deepest(b, a));
        // Between those that are looked at, the outline can go a bit deeper.
        if (Math.abs(deep - APART) < 0.3) return;
        expect(overlap(a, b)).toBe(deep > APART);
        expect(overlap(b, a)).toBe(deep > APART);
        counts[deep > APART ? 'overlap' : 'touch']++;
      }),
      { seed: 20150729, numRuns: 400 },
    );
    expect(Math.min(counts.overlap, counts.touch)).toBeGreaterThan(80);
  });

  test('may share a wider stripe along an edge if somebody allows that, but nothing else', () => {
    const [square, near, nearer] = [put(SQUARE), put(SQUARE, 48.7), put(SQUARE, 48.3)];
    expect([near, nearer].map((other) => overlap(square, other))).toEqual([true, true]);
    expect([near, nearer].map((other) => overlap(square, other, SIDE_BY_SIDE))).toEqual([false, true]);
    // The same for the layers that they are drawn in.
    expect([near, nearer].map((other) => layersOf([square, other]))).toEqual([
      [0, 0],
      [0, 1],
    ]);
  });

  test('can have a side that is typed so short that it has no direction', () => {
    const short = shapeVertices(mustType({ lengths: '[1,1,1,1,0.0000001]', angles: '[90,90,90,90,180]' }));
    expect(polygonEdges(short).some(([from, to]) => from.x === to.x && from.y === to.y)).toBe(true);
    expect(overlap(put(short), put(short, 10))).toBe(true);
    expect(overlap(put(short), put(short, 50))).toBe(false);
    for (const x of [10, 70]) {
      expect(overlap(put(short), put(SQUARE, x))).toBe(x === 10);
      expect(overlap(put(SQUARE, x), put(short))).toBe(x === 10);
    }
  });

  test('overlap whichever comes first, also if one is so narrow that nothing is deep in it', () => {
    const strip = (width: number): Tile => [
      { x: -25, y: -width / 2 },
      { x: 25, y: -width / 2 },
      { x: 25, y: width / 2 },
      { x: -25, y: width / 2 },
    ];
    expect(overlap(strip(3), strip(1.8))).toBe(true);
    expect(overlap(strip(1.8), strip(3))).toBe(true);
    expect(overlap(strip(1.8), strip(1.8))).toBe(false);
    expect([1.8, 3].map((width) => isSliver(strip(width)))).toEqual([true, false]);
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
    const picture = pictureOf(openSaved(corpusText('old/irregular_v02')), 'light') ?? '';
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
