import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { defined, edgeIndex, groupId, type TileDefId, tileDefId, tileId } from '../../src/core/brand.ts';
import { ringOf } from '../../src/core/exact/cyclotomicRing.ts';
import { exactLength, UNIT } from '../../src/core/exact/length.ts';
import { piFraction, type RingSize, rotationStep } from '../../src/core/exact/ring.ts';
import { apply, identity } from '../../src/core/geometry/space.ts';
import { distance, samePlace } from '../../src/core/geometry/vector.ts';
import {
  type Design,
  type EdgeRef,
  EMPTY_DESIGN,
  type ExactGroup,
  type ExactTile,
  type Join,
} from '../../src/core/model/design.ts';
import { edgeInGroup, indexDesign } from '../../src/core/model/designIndex.ts';
import { exactEdges, placeAgainst, pointInGroup } from '../../src/core/model/exactGroup.ts';
import { headingsOf, isPolygon, type KnownShape, sizeOfShape } from '../../src/core/model/exactShape.ts';
import { shapeEdges, shapeVertices } from '../../src/core/model/shape.ts';
import type { TileShape } from '../../src/core/model/tile.ts';
import { validateDesign } from '../../src/core/model/validate.ts';
import { APART } from '../../src/core/tolerances.ts';
import { edgeAt, groupAt } from '../support/commands.ts';
import { sizeOf } from '../support/exact.ts';

const PHI = exactLength(0, [{ coeff: 1, angle: piFraction(1, 5) }]);
const HALF = exactLength(1, [], 2);
const RIGHT = piFraction(1, 2);
const rectangle = (length = PHI): KnownShape => ({
  kind: 'exact',
  angles: [RIGHT, RIGHT, RIGHT, RIGHT],
  lengths: [length, UNIT, length, UNIT],
});
const SQUARE: KnownShape = { kind: 'regular', sides: 4 };
const DART: KnownShape = {
  kind: 'exact',
  angles: [6, 1, 2, 1].map((num) => piFraction(num, 5)),
  lengths: [UNIT, PHI, PHI, UNIT],
};
/** A square with a slit from one side to its middle. At the end of the slit is a corner of 360 degrees. */
const CUT: KnownShape = {
  kind: 'exact',
  angles: [1, 1, 4, 1, 1, 1, 1].map((num) => piFraction(num, 2)),
  lengths: [1, 1, 1, 1, 2, 2, 2].map((length) => exactLength(length)),
};
const SHAPES: readonly KnownShape[] = [
  { kind: 'regular', sides: 3 },
  SQUARE,
  { kind: 'regular', sides: 10 },
  rectangle(),
  rectangle(HALF),
  DART,
];

const defOf = (i: number): TileDefId => tileDefId(`def${i}`);
/** The ring for all of these shapes, and a design with one exact group. */
const RING = sizeOf(30, 2);
function designOf(tiles: readonly ExactTile[], change: Partial<ExactGroup> = {}): Design {
  return {
    ...EMPTY_DESIGN,
    palette: SHAPES.map((shape, i) => ({ id: defOf(i), shape, motif: { kind: 'none' } })),
    groups: [
      {
        kind: 'exact',
        id: groupId('group'),
        ring: RING,
        toCanvas: identity(),
        tiles,
        nonPlanarJoins: [],
        ...change,
      },
    ],
  };
}
const first = (def: number): ExactTile => ({
  id: tileId('tile0'),
  def: defOf(def),
  rotation: rotationStep(0, RING.order),
  vertex0: ringOf(RING.order).zero,
});

interface Choice {
  readonly onto: number;
  readonly edge: number;
  readonly def: number;
  readonly side: number;
}
/** Puts tiles against others, wherever that leads. They can end up on top of each other. */
function grow(
  start: number,
  choices: readonly Choice[],
): { readonly design: Design; readonly asked: readonly Join[] } {
  const tiles = [first(start)];
  const asked: Join[] = [];
  const shapeOf = (tile: ExactTile) => defined(SHAPES[Number(tile.def.slice(3))], 'shape');
  for (const { onto, edge, def, side } of choices) {
    const fixed = defined(tiles[onto % tiles.length], 'tile');
    const edges = exactEdges(fixed, shapeOf(fixed), RING);
    const shape = defined(SHAPES[def % SHAPES.length], 'shape');
    const a = edgeIndex(edge, edges.length);
    const b = edgeIndex(side, shapeVertices(shape).length);
    const place = placeAgainst(defined(edges[a], 'edge'), shape, b, RING);
    const added: ExactTile = { id: tileId(`tile${tiles.length}`), def: defOf(def % SHAPES.length), ...place };
    // Only edges of the same length fit.
    const mine = exactEdges(added, shape, RING)[b];
    if (!mine || !ringOf(RING.order).equals(mine.to, defined(edges[a], 'edge').from)) continue;
    tiles.push(added);
    asked.push({ a: { tile: fixed.id, edge: a }, b: { tile: added.id, edge: b } });
  }
  return { design: designOf(tiles), asked };
}
const choices = fc.array(
  fc.record({ onto: fc.nat(100), edge: fc.nat(20), def: fc.nat(20), side: fc.nat(20) }),
  { maxLength: 12 },
);

describe('tiles in an exact group', () => {
  test('have their corners where the exact numbers say', async () => {
    await fc.assert(
      fc.property(fc.nat(5), choices, (start, more) => {
        const { design } = grow(start, more);
        const index = indexDesign(design);
        for (const { tile, def, toGroup } of index.tiles(groupAt(design, 0))) {
          if (!('vertex0' in tile) || def.shape.kind === 'measured') throw new Error('Not exact');
          const edges = exactEdges(tile, def.shape, RING);
          shapeVertices(def.shape).forEach((vertex, i) => {
            const wanted = pointInGroup(defined(edges[i], 'edge').from, RING);
            expect(distance(apply(toGroup, vertex), wanted)).toBeLessThan(2e-6);
          });
        }
      }),
      { numRuns: 200 },
    );
  });

  test('are joined where their edges are in the same place, and only there', async () => {
    let sound = 0;
    await fc.assert(
      fc.property(fc.nat(5), choices, (start, more) => {
        const { design, asked } = grow(start, more);
        const problems = validateDesign(design);
        const index = indexDesign(design);
        const edges = index
          .tiles(groupAt(design, 0))
          .flatMap(({ id, def }) =>
            shapeEdges(def.shape).map(
              (_, i, { length }): EdgeRef => ({ tile: id, edge: edgeIndex(i, length) }),
            ),
          )
          .map((ref) => ({ ref, line: edgeInGroup(index, ref) }));
        const runsAlong = edges.some((one, i) =>
          edges
            .slice(i + 1)
            .some(
              ({ line }) => samePlace(line[0], one.line[0], APART) && samePlace(line[1], one.line[1], APART),
            ),
        );
        expect(problems.length > 0).toBe(runsAlong);
        if (runsAlong) return;
        sound++;
        for (const { a, b } of asked) expect(index.partner(a)).toEqual({ edge: b, planar: true });
        for (const one of edges) {
          const other = edges.find(
            ({ line }) => samePlace(line[0], one.line[1], APART) && samePlace(line[1], one.line[0], APART),
          );
          expect(index.partner(one.ref)?.edge).toEqual(other?.ref);
        }
      }),
      { numRuns: 300, seed: 1 },
    );
    expect(sound).toBeGreaterThan(100);
  });
});

test('edges depend on the ring and the shape as well as on the place', () => {
  const place = first(1);
  const lengthsIn = (shape: KnownShape, denominator: number) =>
    exactEdges(place, shape, sizeOf(30, denominator)).map(({ from, to }) =>
      distance(pointInGroup(from, sizeOf(30, denominator)), pointInGroup(to, sizeOf(30, denominator))),
    );
  const near = (...lengths: readonly number[]) => lengths.map((length) => expect.closeTo(length, 6));
  expect(lengthsIn(SQUARE, 1)).toEqual(near(50, 50, 50, 50));
  expect(lengthsIn(SQUARE, 2)).toEqual(near(50, 50, 50, 50));
  expect(lengthsIn(rectangle(HALF), 2)).toEqual(near(25, 50, 25, 50));
});

test('places are not mixed up if their numbers are the same written one after another', () => {
  const size = sizeOf(2);
  const ring = ringOf(size.order);
  const at = (right: number, down: number): ExactTile => ({
    id: tileId(`tile at ${right}, ${down}`),
    def: defOf(1),
    rotation: rotationStep(0, size.order),
    vertex0: ring.add(ring.times(ring.power(0), right), ring.times(ring.power(1), down)),
  });
  const design = designOf([at(1, 11), at(11, 1)], { ring: size });
  expect(validateDesign(design)).toEqual([]);
  expect(indexDesign(design).joins(groupAt(design, 0))).toEqual([]);
});

test('an outline turns by what its corners leave of 180 degrees', () => {
  expect(headingsOf([RIGHT, RIGHT, RIGHT, RIGHT], sizeOf(4))).toEqual([0, 2, 4, 6]);
  // The corner of the dart that points inwards comes first, so the others follow from left to right.
  expect(headingsOf(DART.kind === 'exact' ? DART.angles : [], sizeOf(5))).toEqual([0, 4, 7, 11]);
  expect(sizeOfShape(DART)).toEqual(sizeOf(5));
  expect(sizeOfShape(rectangle(HALF))).toEqual(sizeOf(2, 2));
  expect(sizeOfShape({ kind: 'regular', sides: 7 })).toEqual(sizeOf(7));
});

describe('validateDesign finds', () => {
  const sound = grow(1, [
    { onto: 0, edge: 0, def: 1, side: 0 },
    { onto: 1, edge: 1, def: 3, side: 1 },
  ]).design;
  const [tile0, tile1, tile2] = sound.groups[0]?.kind === 'exact' ? sound.groups[0].tiles : [];
  const changed = (change: Partial<ExactGroup>): Design => {
    const [group] = sound.groups;
    if (group?.kind !== 'exact') throw new Error('Not exact');
    return { ...sound, groups: [{ ...group, ...change }] };
  };
  const withTile = (change: object): Design =>
    changed({ tiles: [{ ...defined(tile0, 'tile'), ...change }, defined(tile1, 'tile')] });
  const withShape = (shape: TileShape): Design => ({
    ...sound,
    palette: sound.palette.map((def) => (def.id === defOf(5) ? { ...def, shape } : def)),
  });

  test('nothing wrong with a sound design', () => {
    expect(validateDesign(sound)).toEqual([]);
    for (const shape of SHAPES) expect(isPolygon(shape)).toBe(true);
  });

  test.each<[string, Design]>([
    ['has an impossible ring', changed({ ring: { ...RING, denominator: 0 } })],
    ['has an impossible ring', changed({ ring: { ...RING, denominator: 0.5 } })],
    ['has an impossible ring', changed({ ring: { ...RING, order: 1000 as RingSize['order'] } })],
    ['has an impossible position', withTile({ rotation: 60 })],
    ['has an impossible position', withTile({ rotation: -1 })],
    ['has an impossible position', withTile({ rotation: 0.5 })],
    ['has an impossible position', withTile({ vertex0: [0, 0] })],
    ['has an impossible position', withTile({ vertex0: [0.5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] })],
    ['missing definition', withTile({ def: 'gone' })],
    ['has an impossible shape', withShape({ kind: 'regular', sides: 2 })],
    ['has an impossible shape', withShape({ kind: 'regular', sides: 1009 })],
    ['has an impossible shape', withShape({ ...DART, angles: [RIGHT, RIGHT, RIGHT, RIGHT] })],
    ['has an impossible shape', withShape({ ...DART, lengths: [UNIT, PHI, PHI] })],
    ['has an impossible shape', withShape({ ...DART, angles: [] })],
    ['has an impossible shape', withShape({ ...DART, lengths: [UNIT, UNIT, UNIT, UNIT] })],
    ['has an impossible shape', withShape({ ...rectangle(exactLength(-1)) })],
    ['has an impossible shape', withShape(CUT)],
    ['has an impossible shape', withShape({ ...rectangle({ ...HALF, integer: 0.5 }) })],
  ])('a design that %s', (problem, design) => {
    expect(validateDesign(design)).toEqual([expect.stringContaining(problem)]);
  });

  test('a ring that is too small for the tiles', () => {
    // The square needs right angles, and the rectangle φ as well.
    for (const [order, count] of [
      [5, 3],
      [6, 1],
      [10, 0],
    ] as const) {
      const ring = sizeOf(order);
      const vertex0 = ringOf(ring.order).zero;
      const tiles = [tile0, tile1, tile2].flatMap((tile, i) =>
        tile ? [{ ...tile, rotation: rotationStep(i, ring.order), vertex0 }] : [],
      );
      const problems = validateDesign(changed({ ring, tiles }));
      expect(problems).toHaveLength(count);
      for (const problem of problems) expect(problem).toContain("doesn't contain the shape");
    }
  });

  test('tiles with measured shapes in an exact group', () => {
    const palette = sound.palette.map((def) => ({
      ...def,
      shape: { kind: 'measured' as const, vertices: shapeVertices(def.shape) },
    }));
    const problems = validateDesign({ ...sound, palette });
    expect(problems).toHaveLength(3);
    expect(problems[0]).toContain('has a measured shape');
  });

  test('edges that run along another one, because it is not clear which is joined', () => {
    const copy = { ...defined(tile0, 'tile'), id: tileId('copy') };
    const design = changed({ tiles: [defined(tile0, 'tile'), copy] });
    expect(validateDesign(design)).toHaveLength(4);
    expect(validateDesign(design)[0]).toContain('runs along another one');
  });

  test('edges that are joined by their place and once more', () => {
    const touching = { a: edgeAt(sound, [0, 0, 0]), b: edgeAt(sound, [0, 1, 0]) };
    expect(validateDesign(changed({ nonPlanarJoins: [touching] }))).toHaveLength(2);
    const loose = { a: edgeAt(sound, [0, 0, 1]), b: edgeAt(sound, [0, 2, 0]) };
    expect(validateDesign(changed({ nonPlanarJoins: [loose] }))).toEqual([]);
    expect(indexDesign(changed({ nonPlanarJoins: [loose] })).partner(loose.a)).toEqual({
      edge: loose.b,
      planar: false,
    });
  });
});
