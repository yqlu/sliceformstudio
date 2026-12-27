import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { defined, edgeIndex, type TileId, tileDefId } from '../../src/core/brand.ts';
import { type Cut, hasOneWayApart, type Seam, seamFor } from '../../src/core/commands/seam.ts';
import { identity, translation } from '../../src/core/geometry/space.ts';
import { distance, midpoint } from '../../src/core/geometry/vector.ts';
import { type Design, type EdgeRef, EMPTY_DESIGN, type Join } from '../../src/core/model/design.ts';
import { type DesignIndex, edgeInGroup, edgeKey, indexDesign } from '../../src/core/model/designIndex.ts';
import type { TileDef } from '../../src/core/model/tile.ts';
import { groupAt, mustRun, run, tileAt } from '../support/commands.ts';
import { idSource, openCorpus, openExact } from '../support/compare.ts';
import { enclosedTiles, withoutTiles } from '../support/gaps.ts';
import { DESIGNS } from '../support/recordings.ts';

const SQUARE: TileDef = {
  id: tileDefId('square'),
  shape: { kind: 'regular', sides: 4 },
  motif: { kind: 'none' },
};
/** Edges of a square that isn't turned. */
const [BOTTOM, LEFT, TOP, RIGHT] = [0, 1, 2, 3];
const SIZE = 6;
/** 6 rows of 6 squares, from the upper left. */
const GRID: Design = (() => {
  const newId = idSource('new');
  let design: Design = { ...EMPTY_DESIGN, palette: [SQUARE] };
  design = mustRun(design, { kind: 'placeTile', def: SQUARE.id, at: identity() }, newId);
  for (let i = 1; i < SIZE * SIZE; i++) {
    const isFirst = i % SIZE === 0;
    const fixed = {
      tile: tileAt(design, 0, isFirst ? i - SIZE : i - 1).id,
      edge: edgeIndex(isFirst ? BOTTOM : RIGHT, 4),
    };
    const moving = { def: SQUARE.id, edge: edgeIndex(isFirst ? TOP : LEFT, 4) };
    design = mustRun(design, { kind: 'joinEdges', fixed, moving }, newId);
  }
  return design;
})();
const INDEX = indexDesign(GRID);

/** The edge on the right of a square, or below it. */
const right = (column: number, row: number): EdgeRef => edgeOf(column, row, RIGHT);
const below = (column: number, row: number): EdgeRef => edgeOf(column, row, BOTTOM);
const edgeOf = (column: number, row: number, edge: number): EdgeRef => ({
  tile: tileAt(GRID, 0, row * SIZE + column).id,
  edge: edgeIndex(edge, 4),
});

const along = (...edges: readonly EdgeRef[]): Cut => ({ kind: 'along', edges });
const seamOf = (index: DesignIndex, ...picked: readonly EdgeRef[]): Seam =>
  defined(seamFor(index, along(...picked)), 'seam');
const namesOf = (index: DesignIndex, joins: readonly Join[]) =>
  joins
    .map(({ a }) => midpoint(edgeInGroup(index, a)))
    .map(({ x, y }) => `${Math.round(x)} ${Math.round(y)}`)
    .sort();
/** Whether a seam has exactly these edges. */
function expectEdges(seam: Seam, ...edges: readonly EdgeRef[]): void {
  const wanted = edges.map((edge) => ({ a: edge, b: edge }));
  expect(namesOf(INDEX, seam.joins)).toEqual(namesOf(INDEX, wanted));
}
const sizesOf = ({ parts }: Seam) => parts.map(({ size }) => size);
const ROWS = [0, 1, 2, 3, 4, 5];

describe('in a square of 6 by 6 tiles, a seam', () => {
  test('goes straight on from one edge to both sides', () => {
    expectEdges(seamOf(INDEX, right(2, 3)), ...ROWS.map((row) => right(2, row)));
    expectEdges(seamOf(INDEX, below(0, 1)), ...ROWS.map((column) => below(column, 1)));
    // Also where the way around a corner would be much shorter.
    expectEdges(seamOf(INDEX, right(0, 0)), ...ROWS.map((row) => right(0, row)));
  });

  test('is the same whichever of the two tiles an edge is named by', () => {
    const { edge } = defined(INDEX.partner(right(2, 3)), 'partner');
    expectEdges(seamOf(INDEX, edge), ...ROWS.map((row) => right(2, row)));
  });

  test('takes the shortest way between two edges, and the straightest of those', () => {
    // From one column to the next but one, which is a step of two edges somewhere on the way.
    const seam = seamOf(INDEX, right(1, 0), right(3, 5));
    expect(seam.joins).toHaveLength(6 + 2);
    expect(sizesOf(seam)).toEqual([18, 18]);
    // In steps along the diagonal, and not first down and then across.
    const steps = seamOf(INDEX, right(0, 0), right(4, 5));
    const crossed = steps.joins.map(({ a }) => midpoint(edgeInGroup(INDEX, a)));
    const [from, to] = [right(0, 0), right(4, 5)].map((edge) => midpoint(edgeInGroup(INDEX, edge)));
    if (!from || !to) throw new Error('No ends');
    for (const { x, y } of crossed) {
      const away = Math.abs((to.x - from.x) * (y - from.y) - (to.y - from.y) * (x - from.x));
      expect(away / distance(from, to)).toBeLessThan(50);
    }
  });

  test('depends on where edges are, and not on the order in which they were picked', () => {
    const picked = [right(1, 0), right(2, 2), right(3, 5)] as const;
    const [a, b, c] = picked;
    const wanted = namesOf(INDEX, seamOf(INDEX, ...picked).joins);
    for (const order of [
      [a, c, b],
      [b, a, c],
      [b, c, a],
      [c, a, b],
      [c, b, a],
    ])
      expect(namesOf(INDEX, seamOf(INDEX, ...order).joins)).toEqual(wanted);
  });

  test('has no other edges if those that are picked are enough', () => {
    const corner = [right(1, 0), right(1, 1), below(0, 1), below(1, 1)];
    expectEdges(seamOf(INDEX, ...corner), ...corner);
    // Around a tile in the middle.
    const around = [right(2, 2), right(1, 2), below(2, 1), below(2, 2)];
    const seam = seamOf(INDEX, ...around);
    expectEdges(seam, ...around);
    expect(sizesOf(seam)).toEqual([35, 1]);
  });

  test('has a branch to an edge that it would have to cross itself for', () => {
    const column = ROWS.map((row) => right(2, row));
    const seam = seamOf(INDEX, ...column, below(4, 2));
    expect(sizesOf(seam)).toEqual([18, 9, 9]);
    expectEdges(seam, ...column, below(3, 2), below(4, 2), below(5, 2));
  });

  test('isn’t there without an edge, or for one that isn’t joined', () => {
    expect(seamFor(INDEX, along())).toBeNull();
    expect(seamFor(INDEX, along(edgeOf(0, 0, LEFT)))).toBeNull();
    expect(seamFor(INDEX, along(right(2, 2), edgeOf(0, 0, LEFT)))).toBeNull();
  });

  test('gets over a gap for nothing', () => {
    // Without the tile that is on both sides of the way.
    const gone = tileAt(GRID, 0, 2 * SIZE + 2).id;
    const index = indexDesign(withoutTiles(GRID, new Set([gone])));
    const seam = seamOf(index, right(2, 4));
    expect(sizesOf(seam)).toEqual([18, 17]);
    expect(seam.joins).toHaveLength(5);
  });
});

/** All joined edges of a tile. */
const edgesAround = (index: DesignIndex, tile: TileId): readonly EdgeRef[] =>
  index
    .joins(index.tile(tile).group.id)
    .flatMap(({ a, b }) => (a.tile === tile ? [a] : b.tile === tile ? [b] : []));

describe('a loop', () => {
  /** From the upper left, clockwise around 2 by 2 tiles in the middle. */
  const around = [
    ...[below(2, 1), below(3, 1), right(3, 2), right(3, 3)],
    ...[below(3, 3), below(2, 3), right(1, 3), right(1, 2)],
  ];
  const at = (...places: readonly number[]) => places.map((place) => defined(around[place], 'edge'));

  test('closes by itself once the way back is shorter than the way out', () => {
    // Two edges could as well be a part of a seam across the group.
    expect(seamOf(INDEX, ...at(0, 1)).shape).toBe('across');
    const seam = seamOf(INDEX, ...at(0, 1, 2, 3, 4, 5));
    expect(seam.shape).toBe('loop');
    expectEdges(seam, ...around);
    expect(sizesOf(seam)).toEqual([32, 4]);
    expect(seam.picked).toHaveLength(6);
  });

  test('is only made of what is picked if that is all of it, and then there is nothing to choose', () => {
    const seam = seamOf(INDEX, ...around);
    expectEdges(seam, ...around);
    expect(seam.picked).toHaveLength(8);
    expect(seam.shape).toBeNull();
  });

  test('stays a seam across the group if someone wants that, and the other way round', () => {
    const edges = at(0, 1, 2, 3, 4);
    const across = defined(seamFor(INDEX, { kind: 'along', edges, shape: 'across' }), 'seam');
    expect(across.shape).toBe('across');
    expect(across.joins.length).toBeGreaterThan(8);
    const two = defined(seamFor(INDEX, { kind: 'along', edges: at(0, 5), shape: 'loop' }), 'loop');
    expect(two.shape).toBe('loop');
    // Between the two rows of edges, and back.
    expect(sizesOf(two)[1]).toBeLessThanOrEqual(4);
  });

  test('isn’t suggested for edges in a line', () => {
    for (const rows of [
      [1, 2, 3],
      [0, 3, 5],
      [2, 3, 4, 5],
    ])
      expect(seamOf(INDEX, ...rows.map((row) => right(2, row))).shape).not.toBe('loop');
  });

  test('comes around a bow tie between octagons and dodecagons from the third edge on, and at the latest with the fifth', () => {
    const design = openExact('starter/812filler');
    const index = indexDesign(design);
    const bowTies = enclosedTiles(index).filter((id) => index.tile(id).def.shape.kind !== 'regular');
    expect(bowTies).toHaveLength(4);
    /** All ways to click on so many of six edges, one after another. */
    const orders = (count: number, had: readonly number[] = []): readonly (readonly number[])[] =>
      had.length === count
        ? [had]
        : [0, 1, 2, 3, 4, 5].flatMap((i) => (had.includes(i) ? [] : orders(count, [...had, i])));
    const share = (count: number): number => {
      const right = bowTies.flatMap((tile) => {
        const edges = edgesAround(index, tile);
        return orders(count).map((order) => {
          const seam = seamOf(index, ...order.map((i) => defined(edges[i], 'edge')));
          return seam.parts.length === 2 && seam.parts[1]?.size === 1 && seam.parts[1].has(tile);
        });
      });
      return right.filter(Boolean).length / right.length;
    };
    expect(share(3)).toBeGreaterThan(0.85);
    expect(share(4)).toBeGreaterThan(0.9);
    expect(share(5)).toBe(1);
  });
});

describe('around tiles, a seam', () => {
  const tileOf = (column: number, row: number): TileId => tileAt(GRID, 0, row * SIZE + column).id;
  const around = (...tiles: readonly TileId[]) => seamFor(INDEX, { kind: 'around', tiles });

  test('is their border, and nothing about it is suggested', () => {
    const seam = defined(around(tileOf(2, 2), tileOf(3, 2)), 'seam');
    expect(sizesOf(seam)).toEqual([34, 2]);
    expect(seam.joins).toHaveLength(6);
    expect(seam.picked).toEqual(seam.joins);
    expect(seam.shape).toBeNull();
    expect(sizesOf(defined(around(tileOf(0, 0)), 'corner'))).toEqual([35, 1]);
  });

  test('leaves tiles apart that aren’t next to each other', () => {
    expect(sizesOf(defined(around(tileOf(1, 1), tileOf(4, 4)), 'seam'))).toEqual([34, 1, 1]);
  });

  test('isn’t there for no tile, or for all of them', () => {
    expect(around()).toBeNull();
    expect(around(...INDEX.tiles(groupAt(GRID, 0)).map(({ id }) => id))).toBeNull();
  });
});

describe('there is only one way to take two tiles apart', () => {
  const start = (...edges: readonly (readonly [tile: number, onto: number, own: number])[]): DesignIndex => {
    const newId = idSource('new');
    const empty: Design = { ...EMPTY_DESIGN, palette: [SQUARE] };
    const first = mustRun(empty, { kind: 'placeTile', def: SQUARE.id, at: identity() }, newId);
    return indexDesign(
      edges.reduce((design, [tile, onto, own]) => {
        const fixed = { tile: tileAt(design, 0, tile).id, edge: edgeIndex(onto, 4) };
        const moving = { def: SQUARE.id, edge: edgeIndex(own, 4) };
        return mustRun(design, { kind: 'joinEdges', fixed, moving }, newId);
      }, first),
    );
  };
  const isOneWay = (index: DesignIndex) =>
    index
      .joins(groupAt(index.design, 0))
      .map(({ a, b }) => [hasOneWayApart(index, a), hasOneWayApart(index, b)]);

  test('if nothing else holds them together', () => {
    const row = start([0, RIGHT, LEFT], [1, RIGHT, LEFT]);
    expect(isOneWay(row)).toEqual([
      [true, true],
      [true, true],
    ]);
  });

  test('but not in a ring', () => {
    const ring = start([0, RIGHT, LEFT], [1, BOTTOM, TOP], [2, LEFT, RIGHT]);
    expect(isOneWay(ring)).toHaveLength(4);
    expect(isOneWay(ring).flat()).not.toContain(true);
  });

  test('if they share several edges and nothing else', () => {
    // A square in the corner of an L.
    const piece: TileDef = {
      id: tileDefId('corner'),
      shape: {
        kind: 'exact',
        angles: [1, 1, 1, 1, 1, 3].map((num) => ({ num, den: 2 })),
        lengths: [1, 2, 2, 1, 1, 1].map((integer) => ({ integer, cosines: [], denominator: 1 })),
      },
      motif: { kind: 'none' },
    };
    const newId = idSource('new');
    const empty: Design = { ...EMPTY_DESIGN, palette: [SQUARE, piece] };
    let design = mustRun(empty, { kind: 'placeTile', def: piece.id, at: identity() }, newId);
    const fixed = { tile: tileAt(design, 0, 0).id, edge: edgeIndex(4, 6) };
    const moving = { def: SQUARE.id, edge: edgeIndex(BOTTOM, 4) };
    design = mustRun(design, { kind: 'joinEdges', fixed, moving }, newId);
    expect(isOneWay(indexDesign(design))).toEqual([
      [true, true],
      [true, true],
    ]);
  });

  test('for a link, but not for a free edge', () => {
    const newId = idSource('made');
    const link = { a: edgeOf(0, 0, LEFT), b: edgeOf(5, 0, RIGHT) };
    const linked = indexDesign(mustRun(GRID, { kind: 'linkEdges', link }, newId));
    expect(hasOneWayApart(linked, link.a)).toBe(true);
    expect(hasOneWayApart(linked, edgeOf(0, 1, LEFT))).toBe(false);
  });
});

describe('breaking along a seam', () => {
  test('splits the group in one step, and the largest part stays where it was in the list', () => {
    const newId = idSource('made');
    const two = mustRun(GRID, { kind: 'placeTile', def: SQUARE.id, at: translation(900, 0) }, newId);
    const seam = seamOf(INDEX, right(1, 3));
    const broken = mustRun(two, { kind: 'breakSeam', edges: seam.joins.map(({ a }) => a) }, newId);
    expect(broken.groups.map(({ tiles }) => tiles.length)).toEqual([24, 1, 12]);
    expect(broken.groups[0]?.id).toBe(groupAt(GRID, 0));
    expect(broken.groups.map(({ kind }) => kind)).toEqual(['exact', 'exact', 'exact']);
    // Away from each other, by a fifth of an edge each.
    const [large, small] = [broken.groups[0], broken.groups[2]].map(
      (group) => defined(group, 'part').toCanvas.e,
    );
    expect(defined(large, 'x') - defined(small, 'x')).toBeCloseTo(20, 6);
  });

  test('is refused if the tiles are still connected, and changes nothing then', () => {
    const newId = idSource('made');
    const edges = ROWS.slice(1).map((row) => right(2, row));
    expect(run(GRID, { kind: 'breakSeam', edges }, newId)).toMatchObject({
      error: { kind: 'stillConnected' },
    });
    const free = edgeOf(0, 0, LEFT);
    expect(run(GRID, { kind: 'breakSeam', edges: [free] }, newId)).toMatchObject({
      error: { kind: 'notJoined' },
    });
    expect(run(GRID, { kind: 'breakSeam', edges: [] }, newId)).toMatchObject({ error: { kind: 'notFound' } });
  });

  test('leaves links alone', () => {
    const newId = idSource('made');
    const link = { a: edgeOf(0, 0, LEFT), b: edgeOf(5, 0, RIGHT) };
    const linked = mustRun(GRID, { kind: 'linkEdges', link }, newId);
    const seam = seamOf(indexDesign(linked), right(2, 0));
    expect(sizesOf(seam)).toEqual([18, 18]);
    const broken = mustRun(linked, { kind: 'breakSeam', edges: seam.joins.map(({ b }) => b) }, newId);
    expect(broken.links).toEqual([link]);
    expect(indexDesign(broken).surfaces).toHaveLength(1);
  });
});

describe.each(DESIGNS)('in %s', (name) => {
  const exact = { ...openExact(name), colors: [] };
  const measured = { ...openCorpus(name).design, colors: [] };
  const groups = exact.groups.flatMap(({ id }, g) => (indexDesign(exact).joins(id).length > 0 ? [g] : []));

  test('every joined edge has a seam, and breaking it gives the parts that it says', () => {
    const newId = idSource('made');
    for (const design of [exact, measured]) {
      const index = indexDesign(design);
      for (const g of groups) {
        const joins = index.joins(groupAt(design, g));
        // Enough to have some from everywhere. All 16,000 take a while.
        const step = Math.max(1, Math.floor(joins.length / 12));
        for (const { a } of joins.filter((_, i) => i % step === 0)) {
          const seam = seamOf(index, a);
          expect(seam.joins.map((join) => edgeKey(join.a))).toContain(edgeKey(a));
          const partOf = ({ tile }: EdgeRef) => seam.parts.findIndex((part) => part.has(tile));
          for (const join of seam.joins) expect(partOf(join.a)).not.toBe(partOf(join.b));
        }
        const seam = seamOf(index, defined(joins[Math.floor(joins.length / 2)], 'join').a);
        if (seam.parts.length === 2) {
          // So whoever picks one edge after another never splits the group too early.
          for (const left of seam.joins.slice(0, 5)) {
            const fewer = seam.joins.filter((join) => join !== left).map(({ a }) => a);
            const again = fewer.length > 0 ? seamOf(index, ...fewer) : null;
            if (again) expect(again.joins.length).toBeGreaterThan(fewer.length);
          }
        }
        const broken = mustRun(design, { kind: 'breakSeam', edges: seam.joins.map(({ a }) => a) }, newId);
        expect(broken.groups).toHaveLength(design.groups.length + seam.parts.length - 1);
        const left = broken.groups.reduce((sum, { id }) => sum + indexDesign(broken).joins(id).length, 0);
        const before = design.groups.reduce((sum, { id }) => sum + index.joins(id).length, 0);
        expect(before - left).toBe(seam.joins.length);
      }
    }
  });
});

test('there is nearly always a seam through any few edges, also with gaps in the group', () => {
  const designs = ['starter/girih', 'starter/812filler', 'gallery/festival', 'gallery/whirlpool'].flatMap(
    (name) => {
      const design = { ...openExact(name), colors: [] };
      const inner = enclosedTiles(indexDesign(design));
      return [design, withoutTiles(design, new Set(inner.filter((_, i) => i % 5 === 0)))];
    },
  );
  let [none, all] = [0, 0];
  fc.assert(
    fc.property(
      fc.constantFrom(...designs),
      fc.array(fc.nat(1e6), { minLength: 1, maxLength: 4 }),
      (design, places) => {
        const index = indexDesign(design);
        const joins =
          design.groups.map(({ id }) => index.joins(id)).sort((a, b) => b.length - a.length)[0] ?? [];
        const picked = places.map((place) => defined(joins[place % joins.length], 'join').a);
        const seam = seamFor(index, along(...picked));
        all++;
        if (!seam) {
          none++;
          return;
        }
        const has = new Set(seam.joins.map(({ a }) => edgeKey(a)));
        for (const edge of picked) expect(has.has(edgeKey(edge))).toBe(true);
        mustRun(design, { kind: 'breakSeam', edges: seam.joins.map(({ a }) => a) }, idSource('made'));
      },
    ),
    { seed: 8, numRuns: 400, endOnFailure: true },
  );
  expect(none / all).toBeLessThan(0.02);
});
