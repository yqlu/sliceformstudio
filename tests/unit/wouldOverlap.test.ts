// Which joins are refused because tiles would lie on each other.
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { defined, edgeIndex, groupId, tileDefId, tileId } from '../../src/core/brand.ts';
import type { Command } from '../../src/core/commands/command.ts';
import { freeEdges, type PlacedEdge } from '../../src/core/commands/edges.ts';
import { joinProblem } from '../../src/core/commands/joinEdges.ts';
import { ringOf } from '../../src/core/exact/cyclotomicRing.ts';
import { rotationStep } from '../../src/core/exact/ring.ts';
import { ontoEdge } from '../../src/core/geometry/fit.ts';
import { overlap } from '../../src/core/geometry/overlap.ts';
import { type Affine, apply, compose, identity, translation } from '../../src/core/geometry/space.ts';
import { distance, midpoint } from '../../src/core/geometry/vector.ts';
import { type Design, type EdgeRef, EMPTY_DESIGN, type ExactGroup } from '../../src/core/model/design.ts';
import { DesignIndex, indexDesign, type PlacedTile } from '../../src/core/model/designIndex.ts';
import { shapeEdges, shapeVertices } from '../../src/core/model/shape.ts';
import type { TileDef } from '../../src/core/model/tile.ts';
import { APART } from '../../src/core/tolerances.ts';
import { regularTileDef, typedTileDef } from '../../src/core/typed/newTileDef.ts';
import { mustRun, run } from '../support/commands.ts';
import { idSource } from '../support/compare.ts';
import { sizeOf } from '../support/exact.ts';
import { EXACT_TILES, nat, pick } from '../support/randomCommands.ts';

function made(result: { ok: true; value: TileDef } | { ok: false; error: unknown }): TileDef {
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.value;
}
const newId = idSource('new');
const SQUARE = defined(EXACT_TILES[1], 'square');
const [NONAGON, OCTADECAGON] = [made(regularTileDef(9, newId)), made(regularTileDef(18, newId))];
/** What is left between two of each. Every other corner is a tip, and the ones in between are not all the same. */
const STAR = made(typedTileDef({ lengths: '', angles: '[60,200,60,220,60,200,60,220]' }, newId));

type Moving = Extract<Command, { kind: 'joinEdges' }>['moving'];
const isRefused = (index: DesignIndex, fixed: EdgeRef, moving: Moving): boolean =>
  joinProblem(index, { fixed, moving })?.kind === 'tilesWouldOverlap';
const place = (def: TileDef, x = 0): Command => ({ kind: 'placeTile', def: def.id, at: translation(x, 0) });
const freeIn = (design: Design, g: number): readonly PlacedEdge[] => {
  const index = indexDesign(design);
  return freeEdges(index, index.tiles(defined(design.groups[g], 'group').id));
};

type Cell = readonly [x: number, y: number];
/** A group of squares at whole places. */
function squares(name: string, cells: readonly Cell[]): ExactGroup {
  const size = sizeOf(2);
  const ring = ringOf(size.order);
  return {
    kind: 'exact',
    id: groupId(name),
    ring: size,
    toCanvas: identity(),
    crop: null,
    tiles: cells.map(([x, y], i) => ({
      id: tileId(`${name}/${i}`),
      def: SQUARE.id,
      rotation: rotationStep(0, size.order),
      vertex0: ring.add(ring.times(ring.power(0), x), ring.times(ring.power(1), y)),
    })),
  };
}
const middleOf = ({ toGroup }: PlacedTile) => apply(toGroup, { x: 0, y: 0 });

describe('a star between nonagons and 18-gons', () => {
  /** A ring of four tiles. The edges 1 and 2 of each are the ones around the gap. */
  function ring(): Design {
    let design = mustRun(
      { ...EMPTY_DESIGN, palette: [NONAGON, OCTADECAGON, STAR] },
      place(OCTADECAGON),
      newId,
    );
    for (const def of [NONAGON, OCTADECAGON, NONAGON]) {
      const last = defined(design.groups[0]?.tiles.at(-1), 'tile').id;
      const count = shapeEdges(def.shape).length;
      const moving = { def: def.id, edge: edgeIndex(3, count) };
      design = mustRun(
        design,
        { kind: 'joinEdges', fixed: { tile: last, edge: edgeIndex(0, 18) }, moving },
        newId,
      );
    }
    return design;
  }
  const design = ring();
  const index = indexDesign(design);
  const aroundGap = defined(design.groups[0], 'group').tiles.flatMap(({ id }) =>
    [1, 2].map((edge) => ({ tile: id, edge: edgeIndex(edge, 9) })),
  );
  const starEdge = (edge: number) => ({ def: STAR.id, edge: edgeIndex(edge, 8) });

  test('fits a quarter of the edges around its gap, and closes it there', () => {
    expect(index.joins(defined(design.groups[0], 'group').id)).toHaveLength(4);
    for (let edge = 0; edge < 8; edge++) {
      const fitting = aroundGap.filter((fixed) => !joinProblem(index, { fixed, moving: starEdge(edge) }));
      expect(fitting).toHaveLength(2);
      for (const fixed of fitting) {
        const filled = mustRun(design, { kind: 'joinEdges', fixed, moving: starEdge(edge) }, newId);
        const [group] = filled.groups;
        expect(group?.kind).toBe('exact');
        expect(indexDesign(filled).joins(defined(group, 'group').id)).toHaveLength(4 + 8);
      }
    }
  });

  test('is refused at the others, unless tiles may overlap', () => {
    const fixed = defined(
      aroundGap.find((edge) => isRefused(index, edge, starEdge(0))),
      'edge',
    );
    const join = { kind: 'joinEdges', fixed, moving: starEdge(0) } as const;
    expect(run(design, join, newId)).toMatchObject({ ok: false, error: { kind: 'tilesWouldOverlap' } });
    expect(run(design, { ...join, mayOverlap: true }, newId).ok).toBe(true);
    // The same for one that is on the canvas already.
    const placed = mustRun(design, place(STAR, 900), newId);
    const moving = { tile: defined(placed.groups[1]?.tiles[0], 'tile').id, edge: edgeIndex(0, 8) };
    expect(aroundGap.map((edge) => isRefused(indexDesign(placed), edge, moving))).toEqual(
      aroundGap.map((edge) => isRefused(index, edge, starEdge(0))),
    );
  });
});

describe('groups that wind around', () => {
  /** Two hooks. They are joined at the top, and their feet meet at the bottom if one is too long. */
  test.each([
    [2, false],
    [3, true],
  ])('hooks with a foot of %i squares: refused is %s', (foot, refused) => {
    const down = Array.from({ length: 13 }, (_, y) => y);
    const one = [
      ...down.map((y): Cell => [0, y]),
      ...Array.from({ length: foot }, (_, x): Cell => [x + 1, 12]),
    ];
    const other: readonly Cell[] = [[1, 0], [2, 0], [3, 0], ...down.map((y): Cell => [4, y]), [3, 12]];
    const design = { ...EMPTY_DESIGN, palette: [SQUARE], groups: [squares('a', one), squares('b', other)] };
    const index = new DesignIndex(design);
    // The edge between the first two squares, seen from both sides.
    const pairs = freeIn(design, 0).flatMap((a) =>
      freeIn(design, 1)
        .filter((b) => distance(midpoint(a.line), midpoint(b.line)) < 1)
        .map((b) => [a, b] as const),
    );
    const [a, b] = defined(
      pairs.find(([{ ref }]) => ref.tile === 'a/0'),
      'edge',
    );
    expect(isRefused(index, a.ref, b.ref)).toBe(refused);
    expect(isRefused(index, b.ref, a.ref)).toBe(refused);
  });

  /** Turns now and then, and never goes over itself. */
  const chain = fc
    .array(fc.constantFrom(...Array.from({ length: 12 }, () => 0), 1, 3), {
      minLength: 8,
      maxLength: 45,
      size: 'max',
    })
    .map((turns) => {
      const cells: Cell[] = [[0, 0]];
      const taken = new Set(['0,0']);
      let heading = 0;
      for (const turn of turns) {
        heading = (heading + turn) % 4;
        const [x, y] = defined(cells.at(-1), 'cell');
        const next: Cell = [x + ([1, 0, -1, 0][heading] ?? 0), y + ([0, 1, 0, -1][heading] ?? 0)];
        if (taken.has(next.join())) continue;
        taken.add(next.join());
        cells.push(next);
      }
      return cells;
    });

  test('are refused if and only if they share a place', async () => {
    const counts = { apart: 0, near: 0, far: 0 };
    await fc.assert(
      fc.property(
        chain,
        chain,
        fc.array(fc.tuple(nat, nat), { minLength: 20, maxLength: 20 }),
        (a, b, picks) => {
          const design = { ...EMPTY_DESIGN, palette: [SQUARE], groups: [squares('a', a), squares('b', b)] };
          const index = new DesignIndex(design);
          const [stays, comes] = [freeIn(design, 0), freeIn(design, 1)];
          const there = index.tiles(groupId('a')).map(middleOf);
          for (const [n, m] of picks) {
            const [fixed, moving] = [defined(pick(stays, n), 'edge'), defined(pick(comes, m), 'edge')];
            const onto = ontoEdge(fixed.line, moving.line);
            const shared = index
              .tiles(groupId('b'))
              .map((tile) => apply(onto, middleOf(tile)))
              .filter((middle) => there.some((other) => distance(middle, other) < 1));
            expect(isRefused(index, fixed.ref, moving.ref)).toBe(shared.length > 0);
            const nearest = Math.min(...shared.map((middle) => distance(middle, midpoint(fixed.line))));
            counts[shared.length === 0 ? 'apart' : nearest < 250 ? 'near' : 'far']++;
          }
        },
      ),
      { seed: 20150729, numRuns: 300 },
    );
    // The one place that they share can be anywhere.
    expect(Math.min(counts.apart, counts.near, counts.far)).toBeGreaterThan(100);
  });
});

const growth = fc.record({
  first: nat,
  more: fc.array(fc.tuple(nat, nat, nat), { maxLength: 9, size: 'max' }),
});
type Growth = typeof growth extends fc.Arbitrary<infer G> ? G : never;
/** A group of tiles that don't overlap. */
function grow(design: Design, { first, more }: Growth, x: number): Design {
  const def = defined(pick(design.palette, first), 'definition');
  let next = mustRun(design, place(def, x), newId);
  const g = next.groups.length - 1;
  for (const [where, which, edge] of more) {
    const fixed = defined(pick(freeIn(next, g), where), 'edge').ref;
    const added = defined(pick(next.palette, which), 'definition');
    const moving = { def: added.id, edge: edgeIndex(edge, shapeEdges(added.shape).length) };
    const result = run(next, { kind: 'joinEdges', fixed, moving }, newId);
    if (result.ok) next = result.value;
  }
  return next;
}

test('looking only at tiles near the outline gives the same as comparing all of them', async () => {
  const palette = [...EXACT_TILES, NONAGON, OCTADECAGON, STAR];
  const cornersOf = ({ def, toGroup }: PlacedTile, by: Affine<'group', 'group'> = identity()) =>
    shapeVertices(def.shape).map((corner) => apply(compose(by, toGroup), corner));
  const counts = { refused: 0, fits: 0 };
  await fc.assert(
    fc.property(
      growth,
      growth,
      fc.array(fc.tuple(nat, nat), { minLength: 8, maxLength: 8 }),
      (a, b, picks) => {
        const design = grow(grow({ ...EMPTY_DESIGN, palette }, a, 0), b, 3000);
        const index = indexDesign(design);
        const [stays, comes] = design.groups.map(({ id }) => index.tiles(id));
        for (const [n, m] of picks) {
          const [fixed, moving] = [
            defined(pick(freeIn(design, 0), n), 'edge'),
            defined(pick(freeIn(design, 1), m), 'edge'),
          ];
          const onto = ontoEdge(fixed.line, moving.line);
          const wanted = defined(comes, 'tiles').some((tile) =>
            defined(stays, 'tiles').some((other) => overlap(cornersOf(tile, onto), cornersOf(other), APART)),
          );
          expect(isRefused(index, fixed.ref, moving.ref)).toBe(wanted);
          counts[wanted ? 'refused' : 'fits']++;
        }
      },
    ),
    { seed: 20150729, numRuns: 150 },
  );
  expect(Math.min(counts.refused, counts.fits)).toBeGreaterThan(100);
});

test('a tile whose outer edges are all linked is still in the way', () => {
  // From the left end of a row of three, this goes around and into the last one.
  const around: readonly Cell[] = [
    [-1, 0],
    [-1, 1],
    [0, 1],
    [1, 1],
    [2, 1],
    [2, 0],
  ];
  const row: readonly Cell[] = [
    [0, 0],
    [1, 0],
    [2, 0],
  ];
  const singles = Array.from({ length: 7 }, (_, i) => squares(`single${i}`, [[0, 0]]));
  const groups = [squares('row', row), squares('around', around), ...singles];
  const plain: Design = { ...EMPTY_DESIGN, palette: [SQUARE], groups };
  const [left, ...others] = freeIn(plain, 0).toSorted((a, b) => midpoint(a.line).x - midpoint(b.line).x);
  const links = others.map(({ ref }, i) => ({ a: ref, b: defined(freeIn(plain, i + 2)[0], 'edge').ref }));
  expect(links).toHaveLength(7);
  const design: Design = { ...plain, links };
  expect(freeIn(design, 0)).toHaveLength(1);
  const end = defined(left, 'edge');
  const against = freeIn(design, 1).filter(({ line }) => distance(midpoint(line), midpoint(end.line)) < 1);
  expect(against).toHaveLength(1);
  expect(isRefused(new DesignIndex(design), end.ref, defined(against[0], 'edge').ref)).toBe(true);
});

test('is only asked if both groups are exact', () => {
  const dodecagon = defined(EXACT_TILES[4], 'dodecagon');
  const rounded: TileDef = {
    ...dodecagon,
    id: tileDefId('rounded'),
    shape: { kind: 'measured', vertices: shapeVertices(dodecagon.shape) },
  };
  // Three of them don't have room around a corner.
  const refused = [dodecagon, rounded].flatMap((first) =>
    [dodecagon, rounded].map((second) => {
      const start = mustRun({ ...EMPTY_DESIGN, palette: [dodecagon, rounded] }, place(first), newId);
      const tile = defined(start.groups[0]?.tiles[0], 'tile').id;
      const at = (edge: number) => ({ tile, edge: edgeIndex(edge, 12) });
      const moving = { def: second.id, edge: edgeIndex(0, 12) };
      const two = mustRun(
        start,
        { kind: 'joinEdges', fixed: at(0), moving: { ...moving, def: first.id } },
        newId,
      );
      const apart = mustRun(two, place(second, 900), newId);
      const single = { tile: defined(apart.groups[1]?.tiles[0], 'tile').id, edge: moving.edge };
      const answers = [moving, single].map((each) => isRefused(indexDesign(apart), at(1), each));
      expect(isRefused(indexDesign(apart), at(6), moving)).toBe(false);
      expect(answers[0]).toBe(answers[1]);
      return answers[0];
    }),
  );
  expect(refused).toEqual([true, false, false, false]);
});
