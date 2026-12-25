// Edges that lie on each other but aren't joined, which only a file can have.
import { describe, expect, test } from 'vitest';
import { defined, tileDefId } from '../../src/core/brand.ts';
import { joinTouching, missingJoins } from '../../src/core/commands/joinTouching.ts';
import { toRadians } from '../../src/core/geometry/numeric.ts';
import { type Design, EMPTY_DESIGN, type Join, type MeasuredGroup } from '../../src/core/model/design.ts';
import { edgeKey, indexDesign } from '../../src/core/model/designIndex.ts';
import { centered, walkPolygon } from '../../src/core/model/shape.ts';
import { validateDesign } from '../../src/core/model/validate.ts';
import { recognizeDesign } from '../../src/core/recognize/design.ts';
import { groupAt } from '../support/commands.ts';
import { openExact } from '../support/compare.ts';
import { DESIGNS } from '../support/recordings.ts';
import {
  around,
  kitesAndDarts,
  type Order,
  outwards,
  type Tiling,
  TilingBuilder,
} from '../support/tilings.ts';

/** As the app opens a tiling that was built in the legacy app, after someone typed 1.62 for φ. */
function typedKitesAndDarts(tiling: Tiling, order: Order): Design {
  const outline = (lengths: readonly number[], angles: readonly number[]) => ({
    kind: 'measured' as const,
    vertices: centered(walkPolygon(lengths, angles.map(toRadians)).slice(0, -1)),
  });
  const built = new TilingBuilder(tiling, [
    outline([1.62, 1, 1, 1.62], [72, 72, 144, 72]),
    outline([1, 1.62, 1.62, 1], [216, 36, 72, 36]),
  ]);
  built.addPiece([...tiling.tiles.keys()], order);
  return recognizeDesign(built.design).design;
}

const joinNames = (joins: readonly Join[]) =>
  new Set(joins.map(({ a, b }) => [edgeKey(a), edgeKey(b)].sort().join(' ')));

function firstGroup(design: Design): MeasuredGroup {
  const group = defined(design.groups[0], 'group');
  if (group.kind !== 'measured') throw new Error('Not measured');
  return group;
}

describe.each([
  ['outwards', outwards],
  ['around', around],
] as const)('a tiling with rounded sizes, built %s', (_, order) => {
  const tiling = kitesAndDarts(300);
  const design = typedKitesAndDarts(tiling, order);

  test('gets all joins that it missed, and exact positions', () => {
    const missing = missingJoins(design);
    expect(missing.length).toBeGreaterThan(0);
    expect(design.groups.map(({ kind }) => kind)).toEqual(['measured']);
    const before = indexDesign(design).joins(groupAt(design, 0));

    const joined = joinTouching(design);
    expect(validateDesign(joined)).toEqual([]);
    expect(joined.groups.map(({ kind }) => kind)).toEqual(['exact']);
    expect(joinNames(indexDesign(joined).joins(groupAt(joined, 0)))).toEqual(
      joinNames([...before, ...missing]),
    );
    expect(missingJoins(joined)).toEqual([]);
    expect(joinTouching(joined)).toBe(joined);
  });

  test('keeps edges as they are that have a partner', () => {
    const [linked] = missingJoins(design);
    const group = { ...firstGroup(design), nonPlanarJoins: [defined(linked, 'join')] };
    const joined = joinTouching({ ...design, groups: [group] });
    expect(validateDesign(joined)).toEqual([]);
    expect(joined.groups[0]?.nonPlanarJoins).toEqual(group.nonPlanarJoins);
  });
});

describe('a tiling with shapes that aren’t known exactly', () => {
  const altair = openExact('starter/altair');
  const { planarJoins } = firstGroup(altair);
  // A tile in the middle keeps its place through its other joins.
  const [lost, ...others] = planarJoins;
  const design = { ...altair, groups: [{ ...firstGroup(altair), planarJoins: others }] };

  test('is joined where edges are in the same place, within a pixel', () => {
    expect(joinNames(missingJoins(design))).toEqual(joinNames([defined(lost, 'join')]));
    const joined = joinTouching(design);
    expect(joined.groups.map(({ kind }) => kind)).toEqual(['measured']);
    expect(joinNames(firstGroup(joined).planarJoins)).toEqual(joinNames(planarJoins));
  });

  test('keeps edges as they are that have a partner', () => {
    const linked = { ...firstGroup(design), nonPlanarJoins: [defined(lost, 'join')] };
    expect(missingJoins({ ...design, groups: [linked] })).toEqual([]);
  });
});

test('a side that is so short that its ends are in the same place isn’t joined to itself', () => {
  const vertices = centered([
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 0.01, y: 0.01 },
  ]);
  const def = {
    id: tileDefId('sliver'),
    shape: { kind: 'measured', vertices },
    motif: { kind: 'none' },
  } as const;
  const alone = firstGroup(openExact('starter/altair'));
  const [tile] = alone.tiles;
  const design: Design = {
    ...EMPTY_DESIGN,
    palette: [def],
    groups: [{ ...alone, planarJoins: [], tiles: [{ ...defined(tile, 'tile'), def: def.id }] }],
  };
  expect(missingJoins(design)).toEqual([]);
});

test('no design from the gallery, the starters or the old computer misses any', () => {
  // Four pairs of edges in old/irregular_v02 are 2 to 3.5 px apart. They weren't joined because its tiles don't fit, and
  // there is no saying whether they should be.
  const names = [...DESIGNS, 'broken/lost_position_v02'];
  expect(names).toHaveLength(93);
  expect(names.filter((name) => missingJoins(openExact(name)).length > 0)).toEqual([]);
});
