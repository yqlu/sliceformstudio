// Large tilings, built by joining tiles and pieces, always fit together.
import { describe, expect, test } from 'vitest';
import { defined, edgeIndex, tileDefId } from '../../src/core/brand.ts';
import { execute } from '../../src/core/commands/execute.ts';
import { bestFit } from '../../src/core/geometry/fit.ts';
import { EDGE_UNIT, toRadians } from '../../src/core/geometry/numeric.ts';
import { apply, point } from '../../src/core/geometry/space.ts';
import { type EdgeRef, EMPTY_DESIGN } from '../../src/core/model/design.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import { exactEdges } from '../../src/core/model/exactGroup.ts';
import { knownShapeOf } from '../../src/core/model/exactShape.ts';
import { centered, shapeVertices, walkPolygon } from '../../src/core/model/shape.ts';
import type { MeasuredShape } from '../../src/core/model/tile.ts';
import { validateDesign } from '../../src/core/model/validate.ts';
import { recognizeDesign } from '../../src/core/recognize/design.ts';
import { idSource } from '../support/compare.ts';
import {
  around,
  drawnJoins,
  kitesAndDarts,
  type Order,
  octagons,
  outwards,
  pieces,
  rhombs,
  type Tiling,
  TilingBuilder,
} from '../support/tilings.ts';

const COUNT = 1000;
interface Case {
  readonly name: string;
  readonly tiling: (count: number) => Tiling;
  readonly ring: number;
  readonly order: Order;
  /** How many tiles to join one by one. Each join looks at all of them, so 1,000 take four times as long as 500. */
  readonly oneByOne: number;
}
const TILINGS: readonly Case[] = [
  { name: 'squares and octagons', tiling: octagons, ring: 4, order: outwards, oneByOne: 500 },
  {
    name: 'rhombs with multiples of 30 degrees',
    tiling: (count) => rhombs(6, count),
    ring: 6,
    order: around,
    oneByOne: 500,
  },
  {
    name: 'kites and darts with sides of 1 and φ',
    tiling: kitesAndDarts,
    ring: 5,
    order: around,
    oneByOne: COUNT,
  },
  {
    name: 'rhombs with sevenths of 180 degrees',
    tiling: (count) => rhombs(7, count),
    ring: 7,
    order: outwards,
    oneByOne: 500,
  },
];

/** The pairs of edges that should be joined and aren't, or not to each other. */
const missedJoins = (tiling: Tiling, built: TilingBuilder) => {
  const index = indexDesign(built.design);
  return drawnJoins(tiling).filter(([a, b]) => {
    const [partner, wanted] = [index.partner(built.edge(a))?.edge, built.edge(b)];
    return partner?.tile !== wanted.tile || partner.edge !== wanted.edge;
  });
};

function expectPerfect(tiling: Tiling, built: TilingBuilder, order: number): void {
  const { design } = built;
  const index = indexDesign(design);
  const [group, ...others] = design.groups;
  if (group?.kind !== 'exact') throw new Error('Not exact');
  expect(others).toEqual([]);
  expect(group.ring).toEqual({ order, denominator: 1 });
  expect(group.tiles).toHaveLength(tiling.tiles.length);
  expect(validateDesign(design)).toEqual([]);

  const joins = drawnJoins(tiling);
  // Two for each tile with four sides, except for those at the border.
  expect(joins.length).toBeGreaterThan(1.8 * tiling.tiles.length);
  expect(missedJoins(tiling, built)).toEqual([]);
  expect(index.joins(group.id)).toHaveLength(joins.length);
  const endsOf = ({ tile: id, edge }: EdgeRef) => {
    const { tile, def } = index.tile(id);
    if (!('vertex0' in tile)) throw new Error('Not exact');
    return defined(exactEdges(tile, knownShapeOf(def), group.ring)[edge], 'edge');
  };
  for (const [a, b] of joins) {
    const [one, other] = [endsOf(built.edge(a)), endsOf(built.edge(b))];
    expect(one.from).toEqual(other.to);
    expect(one.to).toEqual(other.from);
  }

  // In px, all tiles are where the drawing has them. Corners in the tile frame are rounded to 6 decimals.
  const drawn = tiling.tiles.flatMap(({ corners }) =>
    corners.map(([x, y]) => point<'canvas'>(x * EDGE_UNIT, y * EDGE_UNIT)),
  );
  const placed = tiling.tiles.flatMap((_, t) => {
    const { def, toGroup } = index.tile(built.tile(t));
    return shapeVertices(def.shape).map((vertex) => apply(toGroup, vertex));
  });
  expect(bestFit(placed, drawn).farthest).toBeLessThan(2e-6);
}

describe.each(TILINGS)('$name', ({ tiling: draw, ring, order, oneByOne }) => {
  test(`fit together exactly if ${oneByOne} tiles are joined one by one`, () => {
    const tiling = draw(oneByOne);
    const built = new TilingBuilder(tiling);
    built.addPiece([...tiling.tiles.keys()], order);
    expectPerfect(tiling, built, ring);
  });

  test('fit together exactly if pieces of 1,000 tiles that were built on their own are joined', () => {
    const tiling = draw(COUNT);
    const built = new TilingBuilder(tiling);
    for (const piece of pieces(tiling, 6)) built.addPiece(piece, order);
    expect(built.design.groups.length).toBeGreaterThan(20);
    built.joinPieces();
    expectPerfect(tiling, built, ring);
  });
});

test('joining a tile to 1,000 others takes a few milliseconds', () => {
  const tiling = octagons(COUNT);
  const built = new TilingBuilder(tiling);
  for (const piece of pieces(tiling, 6)) built.addPiece(piece, outwards);
  built.joinPieces();
  const { design } = built;
  const index = indexDesign(design);
  const fixed = defined(
    tiling.tiles
      .flatMap((_, t) => [0, 1, 2, 3].map((e) => built.edge([t, e])))
      .find((edge) => !index.partner(edge)),
    'free edge',
  );
  const moving = { def: defined(design.palette[1], 'square').id, edge: edgeIndex(0, 4) };
  const times = Array.from({ length: 21 }, () => {
    const start = performance.now();
    const joined = execute(design, { kind: 'joinEdges', fixed, moving, planar: true }, idSource('more'));
    // What the editor needs to draw the result.
    if (joined.ok) indexDesign(joined.value);
    return performance.now() - start;
  });
  // It is about 5 on a laptop.
  expect(defined(times.sort((a, b) => a - b)[10], 'median')).toBeLessThan(40);
});

describe('kites and darts, typed with 1.62 for φ, in a tiling of 8 times the size of the starter', () => {
  const tiling = kitesAndDarts(8 * 65);
  const typed = ([lengths, angles]: readonly [readonly number[], readonly number[]]): MeasuredShape => ({
    kind: 'measured',
    vertices: centered(walkPolygon(lengths, angles.map(toRadians)).slice(0, -1)),
  });
  const kiteAndDart = (phi: number) =>
    [
      [
        [phi, 1, 1, phi],
        [72, 72, 144, 72],
      ] as const,
      [
        [1, phi, phi, 1],
        [216, 36, 72, 36],
      ] as const,
    ].map(typed);
  const missed = (shapes: TilingBuilder, order: Order): number => {
    shapes.addPiece([...tiling.tiles.keys()], order);
    return missedJoins(tiling, shapes).length;
  };

  test('miss joins with measured shapes, as in the legacy app', () => {
    const measured = () => new TilingBuilder(tiling, kiteAndDart(1.62));
    expect(missed(measured(), outwards)).toBeGreaterThan(10);
    expect(missed(measured(), around)).toBeGreaterThan(100);
  });

  test('miss none with the exact shapes that they are recognized as', () => {
    const palette = kiteAndDart(1.62).map((shape, i) => ({
      id: tileDefId(`${i}`),
      shape,
      motif: { kind: 'none' as const },
    }));
    const shapes = recognizeDesign({ ...EMPTY_DESIGN, palette }).design.palette.map(({ shape }) => shape);
    expect(shapes).toEqual(tiling.shapes);
    for (const order of [outwards, around]) {
      const built = new TilingBuilder(tiling, shapes);
      expect(missed(built, order)).toBe(0);
      expect(built.design.groups.map(({ kind }) => kind)).toEqual(['exact']);
    }
  });

  test('miss none with φ to 6 decimals, so it was the typed number and not the arithmetic', () => {
    expect(missed(new TilingBuilder(tiling, kiteAndDart(1.618034)), around)).toBe(0);
  });
});
