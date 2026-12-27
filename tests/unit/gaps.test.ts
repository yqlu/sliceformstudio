import { describe, expect, test } from 'vitest';
import { defined, edgeIndex, type TileDefId, tileDefId } from '../../src/core/brand.ts';
import type { Command } from '../../src/core/commands/command.ts';
import { executeAll } from '../../src/core/commands/execute.ts';
import { exactLength } from '../../src/core/exact/length.ts';
import { piFraction } from '../../src/core/exact/ring.ts';
import { fill, fillerFor, gapsLike } from '../../src/core/gap/filler.ts';
import { type Gap, gapAt, gapsIn } from '../../src/core/gap/gaps.ts';
import { translation } from '../../src/core/geometry/space.ts';
import { type Design, EMPTY_DESIGN } from '../../src/core/model/design.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import { isKnown, isPolygon } from '../../src/core/model/exactShape.ts';
import type { ExactShape, TileDef, TileShape } from '../../src/core/model/tile.ts';
import { validateDesign } from '../../src/core/model/validate.ts';
import { groupAt, mustRun, tileAt } from '../support/commands.ts';
import { idSource, openCorpus, openExact } from '../support/compare.ts';
import { enclosedTiles, withoutTiles } from '../support/gaps.ts';
import { DESIGNS } from '../support/recordings.ts';
import { halfRectangles, outwards, TilingBuilder } from '../support/tilings.ts';

const def = (id: string, shape: TileShape): TileDef => ({
  id: tileDefId(id),
  shape,
  motif: { kind: 'none' },
});
const regular = (sides: number) => def(`${sides} sides`, { kind: 'regular', sides });
const RECTANGLE = def('rectangle', {
  kind: 'exact',
  angles: Array.from({ length: 4 }, () => piFraction(1, 2)),
  lengths: [2, 1, 2, 1].map((length) => exactLength(length)),
});

/** A design that grows by one tile at a time, in one group. */
class Building {
  readonly newId = idSource('new');
  design: Design;
  constructor(...palette: readonly TileDef[]) {
    this.design = { ...EMPTY_DESIGN, palette };
  }
  run(command: Command): this {
    this.design = mustRun(this.design, command, this.newId);
    return this;
  }
  place({ id }: TileDef, x = 0): this {
    return this.run({ kind: 'placeTile', def: id, at: translation(x, 0) });
  }
  /** Joins a new tile by one of its edges to an edge of tile number `tile`. */
  add({ id }: TileDef, edge: number, tile: number, onto: number): this {
    const fixed = { tile: tileAt(this.design, 0, tile).id, edge: edgeIndex(onto, 18) };
    return this.run({ kind: 'joinEdges', fixed, moving: { def: id, edge: edgeIndex(edge, 18) } });
  }
  get gaps(): readonly Gap[] {
    return gapsIn(indexDesign(this.design), groupAt(this.design, 0));
  }
}

const [LARGE, SMALL, SQUARE] = [regular(18), regular(9), regular(4)];
/** Two 18-gons and two nonagons around a star. */
const star = () =>
  new Building(LARGE, SMALL).place(LARGE).add(SMALL, 0, 0, 0).add(SMALL, 0, 0, 3).add(LARGE, 0, 1, 6);
/** Rows of squares, from the upper left. */
function grid(columns: number, rows: number): Building {
  const squares = new Building(SQUARE).place(SQUARE);
  for (let i = 1; i < columns; i++) squares.add(SQUARE, 1, i - 1, 3);
  for (let i = columns; i < columns * rows; i++) squares.add(SQUARE, 2, i - columns, 0);
  return squares;
}

const degreesOf = ({ shape }: Gap) =>
  shape.kind === 'exact' ? shape.angles.map(({ num, den }) => (180 * num) / den) : null;

const fillWith = (design: Design, gaps: readonly [Gap, ...Gap[]], newId: () => string) => {
  const filling = fill(indexDesign(design), gaps, newId);
  const result = executeAll(design, filling.commands, newId);
  if (!result.ok) throw new Error(result.error.kind);
  expect(validateDesign(result.value)).toEqual([]);
  return { ...filling, design: result.value };
};

describe('a gap', () => {
  test('has the angles that are left between the tiles', () => {
    const { gaps, design } = star();
    expect(gaps).toHaveLength(1);
    const degrees = degreesOf(defined(gaps[0], 'gap')) ?? [];
    expect([...degrees].sort((a, b) => a - b).map(Math.round)).toEqual([60, 60, 60, 60, 200, 200, 220, 220]);
    // Those of the two tiles take turns.
    expect(Math.abs((degrees.indexOf(200) - degrees.indexOf(220)) % 4)).toBe(2);
    expect(gapsLike(indexDesign(design), defined(gaps[0], 'gap'))).toEqual(gaps);
  });

  test('is only there once it is enclosed', () => {
    const open = new Building(LARGE, SMALL).place(LARGE).add(SMALL, 0, 0, 0).add(SMALL, 0, 0, 3);
    expect(open.gaps).toEqual([]);
  });

  test('is found by each of the edges around it, and not by those on the outline', () => {
    const { gaps, design } = star();
    const index = indexDesign(design);
    const [gap] = gaps;
    expect(gap?.edges.map((edge) => gapAt(index, edge))).toEqual(Array.from({ length: 8 }, () => gap));
    const outer = { tile: tileAt(design, 0, 0).id, edge: edgeIndex(9, 18) };
    expect(index.partner(outer)).toBeUndefined();
    expect(gapAt(index, outer)).toBeNull();
  });

  test('of regular shape makes a regular tile', () => {
    const { design, newId, gaps } = star();
    const [gap] = gaps;
    expect(isPolygon(defined(gap, 'gap').shape as ExactShape)).toBe(true);
    const filled = fillWith(design, [defined(gap, 'gap')], newId);
    expect(filled.def.shape.kind).toBe('exact');
    const octagons = openExact('starter/848');
    const index = indexDesign(octagons);
    const inner = enclosedTiles(index).find((id) => index.tile(id).def.shape.kind === 'regular');
    const without = withoutTiles(octagons, new Set([defined(inner, 'enclosed tile')]));
    const [hole] = gapsIn(indexDesign(without), groupAt(without, 0));
    expect(hole?.shape).toEqual(index.tile(defined(inner, 'enclosed tile')).def.shape);
  });

  test('with a side that is made of two edges has a corner of 180 degrees there', () => {
    const { design } = grid(4, 3);
    const inner = enclosedTiles(indexDesign(design));
    expect(inner).toHaveLength(2);
    const without = withoutTiles(design, new Set(inner));
    const gaps = gapsIn(indexDesign(without), groupAt(without, 0));
    expect(gaps).toHaveLength(1);
    const degrees = degreesOf(defined(gaps[0], 'gap')) ?? [];
    expect([...degrees].sort((x, y) => x - y)).toEqual([90, 90, 90, 90, 180, 180]);
  });

  test('isn’t there if one of its sides is only a part of an edge', () => {
    // Six squares around an area of 1 by 1, and a rectangle over that and the square beside it.
    const around = new Building(RECTANGLE, SQUARE)
      .place(SQUARE)
      .add(SQUARE, 2, 0, 0)
      .add(SQUARE, 2, 1, 0)
      .add(SQUARE, 3, 2, 1)
      .add(SQUARE, 3, 3, 1)
      .add(SQUARE, 0, 4, 2);
    expect(around.gaps).toEqual([]);
    around.add(RECTANGLE, 1, 0, 1);
    expect(tileAt(around.design, 0, 6).def.id).toBe(RECTANGLE.id);
    expect(around.gaps).toEqual([]);
  });

  test('isn’t there if one of its edges is linked', () => {
    const building = star();
    const [gap] = building.gaps;
    const edge = defined(gap?.edges[0], 'edge');
    building.run({ kind: 'placeTile', def: LARGE.id, at: translation(900, 0) });
    const other = { tile: tileAt(building.design, 1, 0).id, edge: edgeIndex(0, 18) };
    building.run({ kind: 'linkEdges', link: { a: edge, b: other } });
    expect(building.gaps).toEqual([]);
    building.run({ kind: 'breakEdge', edge });
    expect(building.gaps).toEqual([gap]);
  });

  test('isn’t enclosed by several groups', () => {
    // The same star, but the last tile only lies there.
    const joined = star();
    const last = tileAt(joined.design, 0, 3);
    const { toCanvas } = defined(joined.design.groups[0], 'group');
    const without = withoutTiles(joined.design, new Set([last.id]));
    const design = mustRun(without, { kind: 'placeTile', def: LARGE.id, at: toCanvas }, joined.newId);
    const index = indexDesign(design);
    expect(design.groups.flatMap(({ id }) => gapsIn(index, id))).toEqual([]);
  });
});

test('two gaps that only share a corner are two', () => {
  const squares = grid(4, 4);
  const { design } = squares;
  const index = indexDesign(design);
  const inner = enclosedTiles(index).map((id) => index.tile(id));
  expect(inner).toHaveLength(4);
  const [first] = inner;
  const across = inner.find(
    ({ toGroup }) =>
      first && Math.abs(toGroup.e - first.toGroup.e) > 1 && Math.abs(toGroup.f - first.toGroup.f) > 1,
  );
  const gone = new Set([defined(first, 'tile').id, defined(across, 'tile across').id]);
  const holes = withoutTiles(design, gone);
  const gaps = gapsIn(indexDesign(holes), groupAt(holes, 0));
  expect(gaps.map(({ shape }) => shape)).toEqual([SQUARE.shape, SQUARE.shape]);
  const filled = fillWith(holes, [defined(gaps[0], 'gap'), defined(gaps[1], 'gap')], squares.newId);
  expect(filled.def.id).toBe(SQUARE.id);
  const [before, after] = [index, indexDesign(filled.design)].map(
    (one) => one.joins(groupAt(design, 0)).length,
  );
  expect(after).toBe(before);
});

describe('filling', () => {
  test('adds a tile without a motif to the palette, joined on all sides', () => {
    const { design, gaps, newId } = star();
    const { def: added, design: filled } = fillWith(design, [defined(gaps[0], 'gap')], newId);
    expect(filled.palette).toEqual([LARGE, SMALL, added]);
    expect(added.motif).toEqual({ kind: 'none' });
    const index = indexDesign(filled);
    expect(enclosedTiles(index)).toEqual([filled.groups[0]?.tiles.at(-1)?.id]);
    expect(filled.groups[0]).toMatchObject({ kind: 'exact', ring: { order: 9, denominator: 1 } });
    expect(gapsIn(index, groupAt(filled, 0))).toEqual([]);
  });

  test('takes the last tile of that shape, if there are several', () => {
    const { design, gaps, newId } = star();
    const [gap] = gaps;
    const { shape } = defined(gap, 'gap');
    if (shape.kind !== 'exact') throw new Error('Not exact');
    // It can begin with another side, but not have others.
    const turned: ExactShape = {
      ...shape,
      angles: [...shape.angles.slice(3), ...shape.angles.slice(0, 3)],
      lengths: [...shape.lengths.slice(3), ...shape.lengths.slice(0, 3)],
    };
    const palette = [def('first', shape), LARGE, def('second', turned), SMALL];
    const filled = fillWith({ ...design, palette }, [defined(gap, 'gap')], newId);
    expect(filled.def.id).toBe('second');
    expect(filled.design.palette).toHaveLength(4);
    expect(enclosedTiles(indexDesign(filled.design))).toHaveLength(1);
  });

  test('never flips a tile', () => {
    const rootOf3 = exactLength(0, [{ coeff: 1, angle: piFraction(1, 6) }]);
    const tiling = halfRectangles(rootOf3, exactLength(2), 50);
    const builder = new TilingBuilder(tiling);
    builder.addPiece([...tiling.tiles.keys()], outwards);
    const whole = builder.design;
    const [half] = whole.palette;
    if (half?.shape.kind !== 'exact') throw new Error('Not exact');
    const flipped = def('flipped', {
      kind: 'exact',
      angles: [...half.shape.angles].reverse(),
      lengths: [...half.shape.lengths.slice(0, 2)].reverse().concat(half.shape.lengths.slice(2)),
    });
    expect(isKnown(flipped.shape) && isPolygon(flipped.shape)).toBe(true);
    const inner = defined(enclosedTiles(indexDesign(whole))[0], 'enclosed tile');
    const design = withoutTiles({ ...whole, palette: [half, flipped] }, new Set([inner]));
    const index = indexDesign(design);
    const [gap] = gapsIn(index, groupAt(design, 0));
    // Otherwise the last one would be taken.
    expect(fillerFor(index, defined(gap, 'gap'))?.id).toBe(half.id);
  });
});

// So a filler is as exact as the tiles around it, and typing its sides and angles can't give a better one.
test.each(DESIGNS)('in %s, every enclosed tile can be made again from the gap that it leaves', (name) => {
  for (const design of [openExact(name), openCorpus(name).design]) {
    const index = indexDesign(design);
    // The same for all that have the same neighbors, and large designs have many.
    const tried = new Map<TileDefId, number>();
    for (const id of enclosedTiles(index)) {
      const { def: taken, group } = index.tile(id);
      const times = tried.get(taken.id) ?? 0;
      if (times === 3) continue;
      tried.set(taken.id, times + 1);
      const without = withoutTiles(design, new Set([id]));
      const next = index.joins(group.id).find(({ a, b }) => a.tile === id || b.tile === id);
      const beside = defined(next && (next.a.tile === id ? next.b : next.a), 'edge around the gap');
      const gap = gapAt(indexDesign(without), beside);
      if (!gap) {
        // The sides that were typed for this design only nearly fit. The tiles around some places are over a pixel apart, so no
        // tile could be joined to all of them any more.
        expect(name).toBe('old/irregular_v02');
        continue;
      }
      if (group.kind === 'exact') expect(isKnown(gap.shape)).toBe(true);
      expect(fillerFor(indexDesign(without), gap)).not.toBeNull();
      // As if the palette didn't have it. What it is called in there makes no difference.
      const palette = [...without.palette.filter((other) => other.id !== taken.id), def('made', gap.shape)];
      const made = fill(indexDesign({ ...without, palette, groups: [], links: [] }), [gap], idSource('new'));
      expect(made.def.id).toBe('made');
      const added: Command = { kind: 'addTileDef', def: made.def };
      const result = executeAll(without, [added, ...made.commands], idSource('new'));
      if (!result.ok) throw new Error(result.error.kind);
      expect(validateDesign(result.value)).toEqual([]);
      const filled = indexDesign(result.value);
      expect(filled.group(group.id).kind).toBe(group.kind);
      expect(filled.joins(group.id)).toHaveLength(index.joins(group.id).length);
    }
  }
});
