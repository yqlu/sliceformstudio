// Commands that fit a design, for tests that run any sequence of them.
import * as fc from 'fast-check';
import {
  defined,
  degrees,
  edgeIndex,
  groupId,
  strandIndex,
  tileDefId,
  tileId,
} from '../../src/core/brand.ts';
import type { Command } from '../../src/core/commands/command.ts';
import { seamFor } from '../../src/core/commands/seam.ts';
import { cropSpots } from '../../src/core/crop/cropSpots.ts';
import { type Affine, compose, identity, rotation, translation } from '../../src/core/geometry/space.ts';
import type { Design, EdgeRef } from '../../src/core/model/design.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import { shapeEdges } from '../../src/core/model/shape.ts';
import type { Motif, TileDef } from '../../src/core/model/tile.ts';
import { regularTileDef, typedTileDef } from '../../src/core/typed/newTileDef.ts';
import { idSource, openCorpus } from './compare.ts';

function made(result: { ok: true; value: TileDef } | { ok: false; error: unknown }): TileDef {
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.value;
}
const defIds = idSource('def');
export const EXACT_TILES: readonly TileDef[] = [3, 4, 6, 8, 12].map((sides) =>
  made(regularTileDef(sides, defIds)),
);
/**
 * Edges of 50 to 51 px, and corners that nearly fit around a point. The first three are exact; the
 * others have a root of a root, or angles too fine for a ring, and stay measured.
 */
export const ROUNDED_TILES: readonly TileDef[] = [
  { lengths: '[1,1,1,1]', angles: '' },
  { lengths: '[1.01,1.01,1.01,1.01]', angles: '' },
  { lengths: '[1.019,1.019,1.019,1.019]', angles: '' },
  { lengths: '[0.85*sqrt(sqrt(2)),0.85*sqrt(sqrt(2)),0.85*sqrt(sqrt(2)),0.85*sqrt(sqrt(2))]', angles: '' },
  {
    lengths: '[0.857*sqrt(sqrt(2)),0.857*sqrt(sqrt(2)),0.857*sqrt(sqrt(2)),0.857*sqrt(sqrt(2))]',
    angles: '',
  },
  { lengths: '', angles: '[119.7,60.3,119.7,60.3]' },
  { lengths: '', angles: '[119.4,60.6,119.4,60.6]' },
].map((typed) => made(typedTileDef(typed, defIds)));
export const RECTANGLE = made(typedTileDef({ lengths: '[2,1,2,1]', angles: '' }, defIds));

export const nat = fc.nat({ max: 1e6 });
export const pick = <T>(list: readonly T[], n: number): T | undefined => list[n % Math.max(1, list.length)];

const movement: fc.Arbitrary<Affine<'canvas', 'canvas'>> = fc
  .record({
    angle: fc.double({ min: -4, max: 4, noNaN: true }),
    x: fc.double({ min: -2000, max: 2000, noNaN: true }),
    y: fc.double({ min: -2000, max: 2000, noNaN: true }),
  })
  .map(({ angle, x, y }) => compose(translation<'canvas'>(x, y), rotation<'canvas'>(angle)));
export const pose = movement.map((by) => compose(by, identity<'group', 'canvas'>()));

const edgesOf = (design: Design, g: number): readonly EdgeRef[] =>
  indexDesign(design)
    .tiles(defined(design.groups[g], 'group').id)
    .flatMap(({ id, def }) =>
      shapeEdges(def.shape).map((_, e, all) => ({ tile: id, edge: edgeIndex(e, all.length) })),
    );
export const freeEdges = (design: Design, g: number): readonly EdgeRef[] =>
  edgesOf(design, g).filter((edge) => !indexDesign(design).partner(edge));

const MOTIFS: readonly Motif[] = [
  { kind: 'none' },
  { kind: 'infer' },
  { kind: 'hankin', angle: degrees(60), offset: 0 },
  { kind: 'star', angle: degrees(60), depth: 1 },
];
export const COMMAND_KINDS = [
  'addTileDef',
  'duplicateTileDef',
  'deleteTileDef',
  'setMotifs',
  'placeTile',
  'transformGroup',
  'bringToFront',
  'copyGroup',
  'deleteGroup',
  'joinEdges',
  'linkEdges',
  'breakEdge',
  'breakSeam',
  'joinTouching',
  'clearCanvas',
  'setCrop',
  'setColors',
  'setSettings',
] as const satisfies readonly Command['kind'][];
/** Fails to compile when a kind of command is missing above. */
export const allKinds: Exclude<Command['kind'], (typeof COMMAND_KINDS)[number]> extends never ? true : false =
  true;

export interface Choice {
  readonly kind: Command['kind'];
  readonly n: readonly number[];
  readonly flag: boolean;
  readonly by: Affine<'canvas', 'canvas'>;
}
export const choice: fc.Arbitrary<Choice> = fc.record({
  kind: fc.oneof(
    { arbitrary: fc.constantFrom(...COMMAND_KINDS), weight: 2 },
    {
      arbitrary: fc.constantFrom('placeTile' as const, 'joinEdges' as const, 'breakEdge' as const),
      weight: 4,
    },
    // Joining and breaking turn crops off, so one that is on and a link would hardly ever meet.
    { arbitrary: fc.constantFrom('setCrop' as const, 'linkEdges' as const), weight: 1 },
  ),
  n: fc.array(nat, { minLength: 4, maxLength: 4 }),
  flag: fc.boolean(),
  by: movement,
});

/** Mostly things that exist, but one in eleven is made up. */
export function commandFrom(design: Design, { kind, n, flag, by }: Choice): Command {
  const [p = 0, q = 0, r = 0] = n;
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
      return { kind, def, at: compose(by, identity<'group', 'canvas'>()) };
    case 'transformGroup': {
      const from = index.hasGroup(group) ? index.group(group).toCanvas : identity<'group', 'canvas'>();
      return { kind, group, toCanvas: compose(by, from) };
    }
    case 'bringToFront':
    case 'copyGroup':
    case 'deleteGroup':
      return { kind, group };
    case 'joinEdges': {
      const moving = flag ? { def, edge: edgeIndex(r, 4) } : real(edges, r, noEdge);
      return { kind, fixed: real(edges, q, noEdge), moving, mayOverlap: p % 2 === 0 };
    }
    case 'linkEdges':
      return { kind, link: { a: real(edges, q, noEdge), b: real(edges, r, noEdge) } };
    case 'breakEdge':
      return { kind, edge: real(flag ? edges : joined, p, noEdge) };
    case 'breakSeam': {
      const picked = [p, q].map((k) => real(flag ? edges : joined, k, noEdge));
      const areJoined = picked.every((edge) => index.hasTile(edge.tile) && index.partner(edge));
      const seam = areJoined && r % 4 > 0 ? seamFor(index, { edges: picked }) : null;
      return { kind, edges: seam?.joins.map(({ a, b }, i) => (i % 2 ? a : b)) ?? picked };
    }
    case 'joinTouching':
    case 'clearCanvas':
      return { kind };
    case 'setCrop': {
      const spots = index.hasGroup(group) ? cropSpots(index, group) : [];
      const corners = [p, q, r, p + q].flatMap((k) => pick(spots, k)?.at ?? []);
      return { kind, group, crop: r % 5 === 0 ? null : { corners, isOn: flag } };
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
  }
}
