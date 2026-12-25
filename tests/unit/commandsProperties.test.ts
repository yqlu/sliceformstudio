import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import {
  defined,
  degrees,
  edgeIndex,
  groupId,
  strandIndex,
  type TileId,
  tileDefId,
  tileId,
} from '../../src/core/brand.ts';
import type { Command } from '../../src/core/commands/command.ts';
import { regularTileDef, typedTileDef } from '../../src/core/commands/newTileDef.ts';
import {
  type Affine,
  compose,
  identity,
  invert,
  rotation,
  translation,
} from '../../src/core/geometry/space.ts';
import {
  type CropPoint,
  type Design,
  type EdgeRef,
  EMPTY_DESIGN,
  type Join,
} from '../../src/core/model/design.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import { shapeEdges } from '../../src/core/model/shape.ts';
import type { Motif, TileDef } from '../../src/core/model/tile.ts';
import { mustRun, run } from '../support/commands.ts';
import { expectAffine, expectNear, idSource, openCorpus, openExact } from '../support/compare.ts';
import { expectSameAfterSaving } from '../support/savedFile.ts';

const SEED = { seed: 20150729 };

function made(result: { ok: true; value: TileDef } | { ok: false; error: unknown }): TileDef {
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.value;
}
const defIds = idSource('def');
const EXACT_TILES: readonly TileDef[] = [3, 4, 6, 8, 12].map((sides) => made(regularTileDef(sides, defIds)));
/** Edges of 50 to 51 px, and corners that nearly fit around a point. */
const ROUNDED_TILES: readonly TileDef[] = [
  { lengths: '[1,1,1,1]', angles: '' },
  { lengths: '[1.01,1.01,1.01,1.01]', angles: '' },
  { lengths: '[1.019,1.019,1.019,1.019]', angles: '' },
  { lengths: '', angles: '[119.7,60.3,119.7,60.3]' },
  { lengths: '', angles: '[119.4,60.6,119.4,60.6]' },
].map((typed) => made(typedTileDef(typed, defIds)));
const RECTANGLE = made(typedTileDef({ lengths: '[2,1,2,1]', angles: '' }, defIds));

const nat = fc.nat({ max: 1e6 });
const pick = <T>(list: readonly T[], n: number): T | undefined => list[n % Math.max(1, list.length)];

const pose = fc
  .record({
    angle: fc.double({ min: -4, max: 4, noNaN: true }),
    x: fc.double({ min: -2000, max: 2000, noNaN: true }),
    y: fc.double({ min: -2000, max: 2000, noNaN: true }),
  })
  .map(({ angle, x, y }) => compose(translation<'canvas'>(x, y), rotation<'group', 'canvas'>(angle)));

/** One tile, and then more from the palette on free edges. Tiles can end up on top of each other. */
const cluster = fc.record({
  first: nat,
  more: fc.array(fc.tuple(nat, nat, nat), { maxLength: 7, size: 'max' }),
});
interface Cluster {
  readonly first: number;
  readonly more: readonly (readonly [number, number, number])[];
}

const edgesOf = (design: Design, g: number): readonly EdgeRef[] =>
  indexDesign(design)
    .tiles(defined(design.groups[g], 'group').id)
    .flatMap(({ id, def }) =>
      shapeEdges(def.shape).map((_, e, all) => ({ tile: id, edge: edgeIndex(e, all.length) })),
    );
const freeEdges = (design: Design, g: number): readonly EdgeRef[] =>
  edgesOf(design, g).filter((edge) => !indexDesign(design).partner(edge));

function addCluster(design: Design, { first, more }: Cluster, newId: () => string): Design {
  const def = defined(pick(design.palette, first), 'definition').id;
  let next = mustRun(design, { kind: 'placeTile', def, at: identity() }, newId);
  const g = next.groups.length - 1;
  for (const [where, which, edge] of more) {
    const fixed = pick(freeEdges(next, g), where);
    const added = defined(pick(next.palette, which), 'definition');
    if (!fixed) break;
    const moving = { def: added.id, edge: edgeIndex(edge, shapeEdges(added.shape).length) };
    const result = run(next, { kind: 'joinEdges', fixed, moving, planar: true }, newId);
    if (result.ok) next = result.value;
  }
  return next;
}
function twoClusters(tiles: readonly TileDef[], a: Cluster, b: Cluster, newId: () => string): Design {
  return addCluster(addCluster({ ...EMPTY_DESIGN, palette: tiles }, a, newId), b, newId);
}

const joinNames = (joins: readonly Join[]): readonly string[] =>
  joins
    .map(({ a, b }) =>
      [a, b]
        .map(({ tile, edge }) => `${tile}/${edge}`)
        .sort()
        .join(' '),
    )
    .sort();
const tileIds = (design: Design, g: number): readonly TileId[] =>
  defined(design.groups[g], 'group').tiles.map((tile) => tile.id);

describe('joining two groups', () => {
  test('and breaking the same edge gives back the same tiles in two groups', async () => {
    const counts = { oneJoin: 0, several: 0 };
    await fc.assert(
      fc.property(cluster, cluster, nat, nat, fc.boolean(), (a, b, onto, from, breakFixed) => {
        const newId = idSource('new');
        const design = twoClusters(EXACT_TILES, a, b, newId);
        const fixed = pick(freeEdges(design, 0), onto);
        const moving = pick(freeEdges(design, 1), from);
        fc.pre(fixed !== undefined && moving !== undefined);
        const joined = mustRun(design, { kind: 'joinEdges', fixed, moving, planar: true }, newId);
        const index = indexDesign(joined);
        expect(joined.groups).toHaveLength(1);
        expect(tileIds(joined, 0)).toEqual([...tileIds(design, 0), ...tileIds(design, 1)]);
        expect(index.partner(fixed)?.edge).toEqual(moving);

        const joinsOf = (d: Design) => d.groups.flatMap((group) => indexDesign(d).joins(group.id));
        const added = joinsOf(joined).length - joinsOf(design).length;
        const broken = mustRun(joined, { kind: 'breakEdge', edge: breakFixed ? fixed : moving }, newId);
        expect(broken.groups).toHaveLength(2);
        expect([...tileIds(broken, 0), ...tileIds(broken, 1)].sort()).toEqual([...tileIds(joined, 0)].sort());
        expect(indexDesign(broken).partner(fixed)).toBeUndefined();
        // Breaking may cut a ring, which splits the tiles differently. With only one join between them, the
        // same two groups come back.
        counts[added === 1 ? 'oneJoin' : 'several']++;
        if (added !== 1) return;
        const parts = [0, 1].map((g) => tileIds(broken, g));
        expect(parts).toContainEqual(tileIds(design, 0));
        expect(parts).toContainEqual(tileIds(design, 1));
        expect(joinNames(joinsOf(broken))).toEqual(joinNames(joinsOf(design)));
        for (const g of [0, 1]) expectSameArrangement(design, broken, tileIds(design, g));
      }),
      { ...SEED, numRuns: 400 },
    );
    expect(counts.oneJoin).toBeGreaterThan(100);
    expect(counts.several).toBeGreaterThan(20);
  });

  test('does not depend on where they sit, even with tiles that barely fit', async () => {
    await fc.assert(
      fc.property(
        fc.constantFrom(EXACT_TILES, ROUNDED_TILES),
        cluster,
        cluster,
        nat,
        nat,
        fc.tuple(pose, pose),
        (tiles, a, b, onto, from, poses) => {
          const newId = idSource('new');
          const design = twoClusters(tiles, a, b, newId);
          const fixed = pick(freeEdges(design, 0), onto);
          const moving = pick(freeEdges(design, 1), from);
          fc.pre(fixed !== undefined && moving !== undefined);
          const command: Command = { kind: 'joinEdges', fixed, moving, planar: true };
          let elsewhere = design;
          design.groups.forEach((group, g) => {
            const toCanvas = defined(poses[g], 'pose');
            elsewhere = mustRun(elsewhere, { kind: 'transformGroup', group: group.id, toCanvas }, newId);
          });
          const one = defined(mustRun(design, command, newId).groups[0], 'group');
          const other = defined(mustRun(elsewhere, command, newId).groups[0], 'group');
          // The fixed group stays where it was put. Everything else is exactly the same.
          expect(other).toEqual({ ...one, toCanvas: poses[0] });
        },
      ),
      { ...SEED, numRuns: 300 },
    );
  });

  test('with planar mode off leaves every tile where it is', async () => {
    await fc.assert(
      fc.property(cluster, cluster, nat, nat, fc.tuple(pose, pose), (a, b, onto, from, poses) => {
        const newId = idSource('new');
        let design = twoClusters(EXACT_TILES, a, b, newId);
        design.groups.forEach((group, g) => {
          const toCanvas = defined(poses[g], 'pose');
          design = mustRun(design, { kind: 'transformGroup', group: group.id, toCanvas }, newId);
        });
        const fixed = pick(freeEdges(design, 0), onto);
        const moving = pick(freeEdges(design, 1), from);
        fc.pre(fixed !== undefined && moving !== undefined);
        const joined = mustRun(design, { kind: 'joinEdges', fixed, moving, planar: false }, newId);
        for (const tile of design.groups.flatMap((group) => indexDesign(design).tiles(group.id))) {
          const wanted = onCanvas(design, tile.id);
          expectNear(onCanvas(joined, tile.id).e, wanted.e, 1e-6, 'x');
          expectNear(onCanvas(joined, tile.id).f, wanted.f, 1e-6, 'y');
          expectNear(onCanvas(joined, tile.id).a, wanted.a, 1e-9, 'turn');
        }
        expect(indexDesign(joined).partner(fixed)).toEqual({ edge: moving, planar: false });
      }),
      { ...SEED, numRuns: 150 },
    );
  });
});

const onCanvas = (design: Design, tile: TileId): Affine<'tile', 'canvas'> => {
  const index = indexDesign(design);
  return index.toCanvas(index.tile(tile));
};

/** Seen from the first of these tiles, the others are in the same places. */
function expectSameArrangement(before: Design, after: Design, tiles: readonly TileId[]): void {
  const first = defined(tiles[0], 'tile');
  const seenFrom = (design: Design, tile: TileId) =>
    compose(invert(onCanvas(design, first)), onCanvas(design, tile));
  for (const tile of tiles) {
    const { a, b, c, d, e, f } = seenFrom(before, tile);
    expectAffine(seenFrom(after, tile), [a, b, c, d, e, f], 1e-8, `tile ${tile}`);
  }
}

const MOTIFS: readonly Motif[] = [
  { kind: 'none' },
  { kind: 'infer' },
  { kind: 'hankin', angle: degrees(60), offset: 0 },
  { kind: 'star', angle: degrees(60), depth: 1 },
];
const KINDS = [
  'addTileDef',
  'duplicateTileDef',
  'deleteTileDef',
  'setMotifs',
  'placeTile',
  'transformGroup',
  'copyGroup',
  'deleteGroup',
  'joinEdges',
  'breakEdge',
  'inferMotifs',
  'clearCanvas',
  'setCrop',
  'setColors',
  'setSettings',
  'setView',
] as const satisfies readonly Command['kind'][];
/** Fails to compile when a kind of command is missing above. */
const allKinds: Exclude<Command['kind'], (typeof KINDS)[number]> extends never ? true : false = true;

interface Choice {
  readonly kind: Command['kind'];
  readonly n: readonly number[];
  readonly flag: boolean;
  readonly at: Affine<'group', 'canvas'>;
}
const choice: fc.Arbitrary<Choice> = fc.record({
  kind: fc.oneof(
    { arbitrary: fc.constantFrom(...KINDS), weight: 1 },
    {
      arbitrary: fc.constantFrom('placeTile' as const, 'joinEdges' as const, 'breakEdge' as const),
      weight: 2,
    },
  ),
  n: fc.array(nat, { minLength: 4, maxLength: 4 }),
  flag: fc.boolean(),
  at: pose,
});

/** Mostly things that exist, but one in eleven is made up. */
function commandFrom(design: Design, { kind, n, flag, at }: Choice): Command {
  const [p = 0, q = 0, r = 0, s = 0] = n;
  const real = <T>(list: readonly T[], k: number, madeUp: T): T =>
    k % 11 === 0 ? madeUp : (pick(list, k) ?? madeUp);
  const index = indexDesign(design);
  const tiles = design.groups.flatMap((group) => index.tiles(group.id));
  const gone = tileId('gone');
  const def = real(
    design.palette.map(({ id }) => id),
    p,
    tileDefId('gone'),
  );
  const group = real(
    design.groups.map(({ id }) => id),
    p,
    groupId('gone'),
  );
  const edges = design.groups.flatMap((_, g) => edgesOf(design, g));
  const noEdge = { tile: tiles[0]?.id ?? gone, edge: edgeIndex(17, 18) };
  const joined = edges.filter((edge) => index.partner(edge));
  switch (kind) {
    case 'addTileDef':
      return { kind, def: defined(pick([RECTANGLE, ...ROUNDED_TILES], p), 'definition') };
    case 'duplicateTileDef':
    case 'deleteTileDef':
      return { kind, def };
    case 'setMotifs':
      return { kind, motifs: [{ def, motif: defined(pick(MOTIFS, q), 'motif') }] };
    case 'placeTile':
      return { kind, def, at };
    case 'transformGroup':
      return { kind, group, toCanvas: at };
    case 'copyGroup':
    case 'deleteGroup':
      return { kind, group };
    case 'joinEdges': {
      const moving = flag ? { def, edge: edgeIndex(r, 4) } : real(edges, r, noEdge);
      return { kind, fixed: real(edges, q, noEdge), moving, planar: s % 3 !== 0 };
    }
    case 'breakEdge':
      return { kind, edge: real(flag ? edges : joined, p, noEdge) };
    case 'inferMotifs':
    case 'clearCanvas':
      return { kind };
    case 'setCrop': {
      const tile = real(
        tiles.map(({ id }) => id),
        p,
        gone,
      );
      const points: readonly CropPoint[] = [
        { kind: 'center', tile },
        { kind: 'vertex', tile, vertex: q % 5 },
        { kind: 'edgeMidpoint', edge: real(edges, r, noEdge) },
      ];
      return { kind, crop: { enabled: flag, points } };
    }
    case 'setColors': {
      const [first] = openCorpus('gallery/brimstone_colored').design.colors;
      const tile = real(
        tiles.map(({ id }) => id),
        p,
        gone,
      );
      const strips = [[{ tile, strand: strandIndex(q % 4) }]];
      const color = { ...defined(first, 'color'), strips };
      return { kind, colors: flag ? [color, color] : [...design.colors, color] };
    }
    case 'setSettings':
      return { kind, settings: { thickness: p % 20 } };
    case 'setView':
      return { kind, view: translation(p, q) };
  }
}

function freeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(freeze);
  }
  return value;
}

test('any sequence of commands never throws, changes no design in place, and gives a valid one that can be saved', async () => {
  expect(allKinds).toBe(true);
  const starts: readonly Design[] = [
    { ...EMPTY_DESIGN, palette: [...EXACT_TILES, RECTANGLE] },
    ...['starter/6434', 'gallery/brimstone_colored', 'old/decagons_infer_v02', 'gallery/foliage'].flatMap(
      (name) => [openCorpus(name).design, openExact(name)],
    ),
    openExact('old/cylinder_v02'),
  ];
  const done = new Map<string, number>();
  await fc.assert(
    fc.property(
      fc.constantFrom(...starts),
      fc.array(choice, { maxLength: 40, size: 'max' }),
      (start, choices) => {
        const newId = idSource('new');
        let design = freeze(start);
        for (const next of choices) {
          const command = commandFrom(design, next);
          // Runs validateDesign on every result.
          const result = run(design, command, newId);
          const outcome = `${command.kind} ${result.ok ? 'done' : result.error.kind}`;
          done.set(outcome, (done.get(outcome) ?? 0) + 1);
          if (result.ok) design = freeze(result.value);
        }
        expectSameAfterSaving(design);
      },
    ),
    { ...SEED, numRuns: 300 },
  );
  for (const kind of KINDS) expect(done.get(`${kind} done`) ?? 0, kind).toBeGreaterThan(5);
  for (const refusal of [
    'joinEdges alreadyConnected',
    'joinEdges edgeAlreadyJoined',
    'joinEdges edgeLengthMismatch',
    'joinEdges notFound',
    'breakEdge notJoined',
    'inferMotifs nothingToInfer',
    'deleteTileDef tileDefInUse',
  ]) {
    expect(done.get(refusal) ?? 0, refusal).toBeGreaterThan(5);
  }
});
