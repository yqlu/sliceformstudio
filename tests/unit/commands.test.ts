import { describe, expect, test } from 'vitest';
import {
  colorGroupId,
  defined,
  degrees,
  edgeIndex,
  groupId,
  hexColor,
  strandIndex,
  tileDefId,
  tileId,
} from '../../src/core/brand.ts';
import { measuredGroup } from '../../src/core/commands/changeGroup.ts';
import type { Command } from '../../src/core/commands/command.ts';
import { compose, identity, translation } from '../../src/core/geometry/space.ts';
import {
  type ColorGroup,
  type Crop,
  DEFAULT_SETTINGS,
  type Design,
  type EdgeRef,
  EMPTY_DESIGN,
  type Group,
  type StrandRef,
} from '../../src/core/model/design.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import type { Motif } from '../../src/core/model/tile.ts';
import { validateDesign } from '../../src/core/model/validate.ts';
import { settleColors } from '../../src/core/trace/settleColors.ts';
import { regularTileDef, typedTileDef } from '../../src/core/typed/newTileDef.ts';
import {
  edgeAt,
  expectCopySteps,
  expectGroups,
  groupAt,
  groupScenario,
  joinList,
  mustRun,
  run,
  tileAt,
} from '../support/commands.ts';
import { idSource, openCorpus, openText } from '../support/compare.ts';
import { recordedScenario } from '../support/recordings.ts';

const newId = idSource('new');
const star: Motif = { kind: 'star', angle: degrees(78.8), depth: 1 };

function refused(design: Design, command: Command): string | null {
  const result = run(design, command, newId);
  return result.ok ? null : result.error.kind;
}

/** A square and a hexagon in the palette, and one of each on the canvas. */
function twoTiles(): Design {
  let design = EMPTY_DESIGN;
  for (const sides of [4, 6]) {
    const def = regularTileDef(sides, newId);
    if (!def.ok) throw new Error('Refused');
    design = mustRun(design, { kind: 'addTileDef', def: def.value }, newId);
    const at = translation<'group', 'canvas'>(sides * 100, 0);
    design = mustRun(design, { kind: 'placeTile', def: def.value.id, at }, newId);
  }
  return design;
}
const defAt = (design: Design, i: number) => defined(design.palette[i], 'definition').id;

describe('joining from the palette', () => {
  test('adds a copy that is already joined, at every edge', () => {
    const design = twoTiles();
    for (let fixed = 0; fixed < 6; fixed++) {
      for (let edge = 0; edge < 4; edge++) {
        const moving = { def: defAt(design, 0), edge: edgeIndex(edge, 4) };
        const command = {
          kind: 'joinEdges',
          fixed: edgeAt(design, [1, 0, fixed]),
          moving,
        } as const;
        const joined = mustRun(design, command, newId);
        expect(joined.groups.map((group) => group.tiles.length)).toEqual([1, 2]);
        expect(joined.palette).toEqual(design.palette);
        expect(joinList(joined, groupAt(joined, 1))).toEqual([`[[0,${fixed}],[1,${edge}],true]`]);

        // The same as placing the tile first and then clicking both edges.
        const at = translation<'group', 'canvas'>(-300, 50);
        const placed = mustRun(design, { kind: 'placeTile', def: moving.def, at }, newId);
        const onCanvas = { ...command, moving: edgeAt(placed, [2, 0, edge]) };
        const byHand = mustRun(placed, onCanvas, newId);
        expect(tileAt(byHand, 1, 1).toGroup).toEqual(tileAt(joined, 1, 1).toGroup);
      }
    }
  });

  test('works for sides that are too short to have a direction', () => {
    // Both ends of the short sides are rounded to the same place.
    const def = typedTileDef({ lengths: '[1,1e-9,1,1e-9]', angles: '[90,90,90,90]' }, newId);
    if (!def.ok) throw new Error('Refused');
    const added = mustRun(EMPTY_DESIGN, { kind: 'addTileDef', def: def.value }, newId);
    const design = mustRun(added, { kind: 'placeTile', def: def.value.id, at: identity() }, newId);
    const moving = { def: def.value.id, edge: edgeIndex(3, 4) };
    const fixed = edgeAt(design, [0, 0, 1]);
    const joined = mustRun(design, { kind: 'joinEdges', fixed, moving }, newId);
    expect(Object.values(tileAt(joined, 0, 1).toGroup).every(Number.isFinite)).toBe(true);
  });

  test('refuses an edge of another length', () => {
    const { design } = openCorpus('starter/57');
    const index = indexDesign(design);
    const free = index
      .tiles(groupAt(design, 0))
      .flatMap((tile) => [0, 1, 2, 3, 4].map((e) => edgeAt(design, [0, tile.position, e])))
      .filter((edge) => !index.partner(edge));
    const answers = free.flatMap((fixed) =>
      design.palette.map((def) =>
        refused(design, {
          kind: 'joinEdges',
          fixed,
          moving: { def: def.id, edge: edgeIndex(0, 5) },
        }),
      ),
    );
    expect(new Set(answers)).toEqual(new Set([null, 'edgeLengthMismatch']));
  });
});

test('edges of different lengths are never joined, but a file with such a join still opens', () => {
  const { steps } = defined(
    groupScenario('non-planar').cases.find(({ name }) => name === 'lengths in non-planar mode'),
    'case',
  );
  const { design } = openText(defined(steps.at(-1)?.slfm, 'file'));
  expect(validateDesign(design)).toEqual([]);
  expect(joinList(design, groupAt(design, 0))).toEqual(['[[0,1],[1,2],true]', '[[0,4],[1,0],false]']);

  // Edge 0 of the pentagon is 34.8 px long, all others are 50 px.
  const pentagon = defAt(design, 1);
  const without: Design = { ...design, links: [] };
  const at = translation<'group', 'canvas'>(500, 0);
  const placed = mustRun(without, { kind: 'placeTile', def: pentagon, at }, newId);
  const fixed = edgeAt(placed, [0, 0, 4]);
  const short = edgeAt(placed, [0, 1, 0]);
  const joining = (moving: Extract<Command, { kind: 'joinEdges' }>['moving']) =>
    refused(placed, { kind: 'joinEdges', fixed, moving });
  const linking = (b: EdgeRef) => refused(placed, { kind: 'linkEdges', link: { a: fixed, b } });
  const elsewhere = edgeAt(placed, [1, 0, 0]);
  expect([short, elsewhere].map(linking)).toEqual(['edgeLengthMismatch', 'edgeLengthMismatch']);
  expect(joining(elsewhere)).toBe('edgeLengthMismatch');
  expect(joining({ def: pentagon, edge: short.edge })).toBe('edgeLengthMismatch');
  // They are in one group, so joining never gets to comparing lengths.
  expect(joining(short)).toBe('alreadyConnected');
  expect(linking(edgeAt(placed, [0, 1, 3]))).toBeNull();
});

test('two edges of one group that already lie on each other can be joined, unlike in the legacy app', () => {
  const { design } = openCorpus('starter/848');
  const group = defined(design.groups[0], 'group');
  if (group.kind !== 'measured') throw new Error('Expected a measured group');
  for (const missed of group.joins) {
    const joins = group.joins.filter((join) => join !== missed);
    const incomplete: Design = { ...design, groups: [{ ...group, joins }] };
    const command = { kind: 'joinEdges', fixed: missed.a, moving: missed.b } as const;
    const joined = mustRun(incomplete, command, newId);
    expect(joinList(joined, group.id)).toEqual(joinList(design, group.id));
    expect(refused(joined, command)).toBe('edgeAlreadyJoined');
  }
});

/** With a second tile exactly on top of the one that an edge is of, joined to it by the same edge of both. */
function stackedOn(design: Design, edge: EdgeRef): Design {
  const { tile, group } = indexDesign(design).tile(edge.tile);
  if (group.kind !== 'exact' || !('vertex0' in tile)) throw new Error('Expected an exact group');
  const measured = measuredGroup(indexDesign(design), group.id);
  const id = tileId(newId());
  const [below] = measured.tiles;
  const stacked: Group = {
    ...measured,
    tiles: [...measured.tiles, { ...defined(below, 'tile'), id }],
    joins: [{ a: edge, b: { ...edge, tile: id } }],
  };
  return { ...design, groups: design.groups.map((one) => (one.id === group.id ? stacked : one)) };
}

test('the two edges that were chosen are joined, even if others are in the same place', () => {
  // Two squares exactly on top of each other, in one group.
  let design = twoTiles();
  const square = defAt(design, 0);
  design = mustRun(design, { kind: 'placeTile', def: square, at: identity() }, newId);
  design = stackedOn(design, edgeAt(design, [2, 0, 0]));
  const hexagon = edgeAt(design, [1, 0, 4]);
  for (const upper of [0, 1]) {
    const chosen = edgeAt(design, [2, upper, 2]);
    for (const pair of [
      { fixed: chosen, moving: hexagon },
      { fixed: hexagon, moving: chosen },
    ]) {
      const joined = mustRun(design, { kind: 'joinEdges', ...pair }, newId);
      expect(indexDesign(joined).partner(chosen)).toEqual({ edge: hexagon, isLink: false });
      expect(indexDesign(joined).partner(edgeAt(design, [2, 1 - upper, 2]))).toBeUndefined();
    }
  }
});

test('an edge that comes to lie on two others is joined to one of them only', () => {
  // Two squares on top of each other, then one below them and one to the right of that. The last square fits
  // into the corner that is left, where its left side lies on both of the first two.
  const [below, left, above, right] = [0, 1, 2, 3] as const;
  let design = twoTiles();
  const square = defAt(design, 0);
  design = mustRun(design, { kind: 'placeTile', def: square, at: identity() }, newId);
  design = stackedOn(design, edgeAt(design, [2, 0, left]));
  const add = (tile: number, at: number, edge: number) => {
    const moving = { def: square, edge: edgeIndex(edge, 4) };
    const fixed = edgeAt(design, [2, tile, at]);
    design = mustRun(design, { kind: 'joinEdges', fixed, moving }, newId);
  };
  add(0, below, above);
  add(2, right, left);
  add(3, above, below);
  const partner = (tile: number) => indexDesign(design).partner(edgeAt(design, [2, tile, right]))?.edge;
  expect(partner(0)).toEqual(edgeAt(design, [2, 4, left]));
  expect(partner(1)).toBeUndefined();
});

test('an edge that has a partner is not joined to another one', () => {
  let design = twoTiles();
  const square = defAt(design, 0);
  const at = translation<'group', 'canvas'>(-300, 50);
  design = mustRun(design, { kind: 'placeTile', def: square, at }, newId);
  const pair = { fixed: edgeAt(design, [1, 0, 0]), moving: edgeAt(design, [0, 0, 1]) };
  design = mustRun(design, { kind: 'joinEdges', ...pair }, newId);
  const free = edgeAt(design, [1, 0, 2]);
  const inSameGroup = { ...pair.fixed, edge: edgeIndex(3, 6) };
  for (const joined of [pair.fixed, pair.moving]) {
    for (const other of [free, inSameGroup, { def: square, edge: edgeIndex(0, 4) }]) {
      expect(refused(design, { kind: 'joinEdges', fixed: joined, moving: other })).toBe('edgeAlreadyJoined');
    }
    expect(refused(design, { kind: 'joinEdges', fixed: free, moving: joined })).toBe('edgeAlreadyJoined');
    for (const link of [
      { a: joined, b: free },
      { a: free, b: joined },
    ]) {
      expect(refused(design, { kind: 'linkEdges', link })).toBe('edgeAlreadyJoined');
    }
  }
  expect(refused(design, { kind: 'joinEdges', ...pair })).toBe('edgeAlreadyJoined');
});

test('an edge cannot be joined to itself', () => {
  const design = twoTiles();
  const edge = edgeAt(design, [0, 0, 0]);
  expect(refused(design, { kind: 'joinEdges', fixed: edge, moving: edge })).toBe('alreadyConnected');
  expect(refused(design, { kind: 'linkEdges', link: { a: edge, b: edge } })).toBe('alreadyConnected');
});

test('a tile joined to itself in a row only loses that join, unlike in the legacy app', () => {
  const scenario = groupScenario('non-planar');
  const { steps } = defined(
    scenario.cases.find(({ name }) => name === 'breaking a tile joined to itself in a row'),
    'case',
  );
  const recorded = steps.filter((step) => step.groups).map((step) => defined(step.groups, 'groups'));
  const [, beforeSelfJoin, , afterBreak] = recorded;
  let { design } = openText(defined(scenario.files.pieces, 'file'));
  const ids = new Map(design.palette.map((def, i) => [def.id, i + 1]));
  const join = (moving: readonly [number, number, number], fixed: readonly [number, number, number]) => {
    const [a, b] = [edgeAt(design, fixed), edgeAt(design, moving)];
    const isLink = moving[0] === fixed[0];
    const command: Command = isLink
      ? { kind: 'linkEdges', link: { a, b } }
      : { kind: 'joinEdges', fixed: a, moving: b };
    design = mustRun(design, command, newId);
  };
  join([2, 0, 1], [1, 0, 3]);
  join([2, 0, 1], [1, 1, 3]);
  join([1, 1, 0], [1, 1, 2]);
  design = mustRun(design, { kind: 'breakEdge', edge: edgeAt(design, [1, 1, 0]) }, newId);
  expectGroups(design, defined(beforeSelfJoin, 'groups'), ids, 'row');
  expect(afterBreak?.[1]?.joins).toEqual([]);
});

describe('a copy', () => {
  const copyOf = (design: Design, g: number) =>
    mustRun(design, { kind: 'copyGroup', group: groupAt(design, g) }, newId);

  test('lands further along each time, also when a copy is copied', () => {
    const { design } = openCorpus('starter/hexagons');
    const three = copyOf(copyOf(copyOf(design, 0), 0), 1);
    [1, 2, 3].forEach((copy) => {
      expectCopySteps(three, 0, copy, copy, `copy ${copy}`);
    });
  });

  test('takes a place that is free again', () => {
    const { design } = openCorpus('starter/hexagons');
    const two = copyOf(copyOf(design, 0), 0);
    const left = mustRun(two, { kind: 'deleteGroup', group: groupAt(two, 1) }, newId);
    expectCopySteps(copyOf(left, 0), 0, 2, 1, 'third copy');
  });

  test('never has a tile that lies exactly on another tile', () => {
    // The hexagon goes from (600, 0) to three steps from the square, which is at (400, 0).
    let design = twoTiles();
    const hexagon = defined(design.groups[1], 'group');
    const toCanvas = compose(translation<'canvas'>(-200 + 3 * 10, 3 * 25), hexagon.toCanvas);
    design = mustRun(design, { kind: 'transformGroup', group: hexagon.id, toCanvas }, newId);
    for (let i = 0; i < 4; i++) design = copyOf(design, 0);
    [1, 2, 4, 5].forEach((steps, i) => {
      expectCopySteps(design, 0, i + 2, steps, `copy ${i + 1}`);
    });

    // Here a square is one step from the second tile of the group.
    const moving = { def: defAt(design, 1), edge: edgeIndex(0, 6) };
    const alone = { ...design, groups: design.groups.slice(0, 1) };
    const fixed = edgeAt(alone, [0, 0, 1]);
    const pair = mustRun(alone, { kind: 'joinEdges', fixed, moving }, newId);
    const { e, f } = indexDesign(pair).toCanvas(tileAt(pair, 0, 1));
    const at = translation<'group', 'canvas'>(e + 10, f + 25);
    const three = mustRun(pair, { kind: 'placeTile', def: defAt(design, 0), at }, newId);
    expectCopySteps(copyOf(three, 0), 0, 2, 2, 'copy of two tiles');
  });
});

describe('colors', () => {
  type SavedColors = { colorMap: { color: { hex: string }; strips: { patternList: unknown[] }[] }[] };
  const summary = (design: Design) =>
    design.colors.map(({ color, strips }) => ({
      color,
      strips: strips.map((strip) =>
        strip.map(({ tile, strand }) => {
          const { group, position } = indexDesign(design).tile(tile);
          return [design.groups.indexOf(group), position, strand];
        }),
      ),
    }));

  test('a new motif takes them off strands between edges that it does not connect', () => {
    const recorded =
      recordedScenario<Record<string, { steps: { do: { kind: string }; after?: { file?: string } }[] }>>(
        'paint-edit',
      );
    const saved = (name: string) =>
      defined(recorded[name]?.steps.find((step) => step.do.kind === 'save')?.after?.file, 'saved file');
    // The same strips are painted in both, but one file was saved before the motif changed and one after.
    const { design } = openText(saved('editAfterReopening'));
    const octagon = defAt(design, 1);
    const edited = mustRun(design, { kind: 'setMotifs', motifs: [{ def: octagon, motif: star }] }, newId);
    const { design: wanted } = openText(saved('saveBeforeRetracing'));
    expect(edited.palette.map((def) => def.motif)).toEqual(wanted.palette.map((def) => def.motif));
    expect(design.colors.map((color) => color.strips.length)).toEqual([2, 2]);
    // The file only has strands that were painted before, and here all of a strip has its color at once.
    expect(summary(edited)).toEqual(summary(settleColors(wanted)));
  });

  test('go with a deleted group', () => {
    const { copyAndDelete } = recordedScenario<{
      copyAndDelete: {
        steps: {
          after?: {
            file?: string;
            strips?: [number, number][][][];
            colors?: { hex: string; strips: [number, number][] }[];
          };
        }[];
      };
    }>('paint-groups');
    const stateAfter = (step: number) => defined(copyAndDelete.steps[step]?.after, 'state');
    const { design } = openCorpus('starter/hexagons');
    const copied = mustRun(design, { kind: 'copyGroup', group: groupAt(design, 0) }, newId);
    const colors = defined(stateAfter(6).colors, 'colors').map(
      ({ hex, strips }, i): ColorGroup => ({
        id: colorGroupId(`color${i}`),
        color: defined(hexColor(hex), 'color'),
        strips: strips.map(([group, strip]) =>
          defined(stateAfter(5).strips?.[group]?.[strip], 'strip').map(
            ([tile, strand]): StrandRef => ({
              tile: tileAt(copied, group, tile).id,
              strand: strandIndex(strand),
            }),
          ),
        ),
      }),
    );
    const painted = mustRun(copied, { kind: 'setColors', colors }, newId);
    const left = mustRun(painted, { kind: 'deleteGroup', group: groupAt(painted, 0) }, newId);

    // The file has null for a strand that is gone.
    const { colorMap }: SavedColors = JSON.parse(defined(stateAfter(9).file, 'saved file'));
    const wanted = colorMap
      .map(({ color, strips }) => ({
        color: color.hex,
        strips: strips
          .map(({ patternList }) => patternList.filter((ref) => ref !== null))
          .filter((strip) => strip.length > 0),
      }))
      .filter(({ strips }) => strips.length > 0);
    expect(wanted).toHaveLength(1);
    expect(summary(left)).toEqual(wanted);
  });

  const colorGroup = (id: string, hex: string, ...strips: readonly StrandRef[]): ColorGroup => ({
    id: colorGroupId(id),
    color: defined(hexColor(hex), 'color'),
    strips: strips.map((strand) => [strand]),
  });

  /** One strand runs from each edge to the next one. */
  const twoStars = (): Design => {
    const design = twoTiles();
    const motifs = design.palette.map(({ id }) => ({ def: id, motif: star }));
    return mustRun(design, { kind: 'setMotifs', motifs }, newId);
  };

  test('are refused on strands of missing tiles, and get different ids', () => {
    const design = twoStars();
    const strand = { tile: tileAt(design, 0, 0).id, strand: strandIndex(0) };
    const missing = { ...strand, tile: tileId('gone') };
    expect(refused(design, { kind: 'setColors', colors: [colorGroup('a', '#f00', missing)] })).toBe(
      'notFound',
    );
    const other = { ...strand, strand: strandIndex(1) };
    const colors = [colorGroup('a', '#f00', strand), colorGroup('a', '#0f0', other)];
    const twice = mustRun(design, { kind: 'setColors', colors }, newId);
    expect(new Set(twice.colors.map((group) => group.id)).size).toBe(2);
  });

  test('that become the same are one group, where the first of them was', () => {
    const design = twoStars();
    const [a, b, c] = [0, 1, 2].map((i) => ({ tile: tileAt(design, 1, 0).id, strand: strandIndex(i) }));
    if (!a || !b || !c) throw new Error('No strands');
    const recolored = [
      colorGroup('red', '#f00', a),
      colorGroup('green', '#0f0', b),
      colorGroup('was blue', '#ff0000', c),
    ];
    const { colors } = mustRun(design, { kind: 'setColors', colors: recolored }, newId);
    expect(colors).toEqual([colorGroup('red', '#f00', a, c), colorGroup('green', '#0f0', b)]);
    // A design never has both, which every command is checked for.
    expect(validateDesign({ ...design, colors: recolored })).toEqual([
      'There are several groups with the color #FF0000',
    ]);
  });
});

describe('crop points', () => {
  test('go with a deleted group', () => {
    const { design } = openCorpus('gallery/foliage');
    expect(design.crop.points.length).toBeGreaterThan(2);
    const more = mustRun(design, { kind: 'copyGroup', group: groupAt(design, 0) }, newId);
    expect(more.crop).toEqual(design.crop);
    const point = { kind: 'center', tile: tileAt(more, 1, 0).id } as const;
    const crop: Crop = { enabled: false, points: [...more.crop.points, point] };
    const cropped = mustRun(more, { kind: 'setCrop', crop }, newId);
    const left = mustRun(cropped, { kind: 'deleteGroup', group: groupAt(more, 0) }, newId);
    expect(left.crop).toEqual({ enabled: false, points: [point] });
  });

  test('are refused on things that do not exist', () => {
    const design = twoTiles();
    const { id: tile } = tileAt(design, 0, 0);
    const refusal = (point: Crop['points'][number]) =>
      refused(design, { kind: 'setCrop', crop: { enabled: true, points: [point] } });
    expect(refusal({ kind: 'vertex', tile, vertex: 3 })).toBeNull();
    expect(refusal({ kind: 'vertex', tile, vertex: 4 })).toBe('notFound');
    expect(refusal({ kind: 'center', tile: tileId('gone') })).toBe('notFound');
    expect(refusal({ kind: 'edgeMidpoint', edge: { tile, edge: edgeIndex(4, 6) } })).toBe('notFound');
  });
});

test('a new motif replaces strands that only one copy had', () => {
  const { design } = openCorpus('old/decagons_infer_v02');
  const own = design.groups.flatMap((group) => group.tiles.filter((tile) => tile.ownStrands));
  expect(own.length).toBeGreaterThan(0);
  const def = defined(own[0], 'tile').def;
  const changed = mustRun(design, { kind: 'setMotifs', motifs: [{ def, motif: star }] }, newId);
  for (const group of changed.groups) {
    for (const tile of group.tiles) {
      if (tile.def === def) expect(tile).not.toHaveProperty('ownStrands');
    }
  }
});

test('a new motif leaves the list of tiles alone if their strands come from the definition', () => {
  // The canvas goes by that, and only draws the strands again.
  const { design } = openCorpus('gallery/girih_ii');
  const def = defined(design.palette[0], 'tile definition').id;
  const changed = mustRun(design, { kind: 'setMotifs', motifs: [{ def, motif: star }] }, newId);
  expect(changed.palette).not.toBe(design.palette);
  expect(changed.groups.map(({ tiles }) => tiles)).toEqual(design.groups.map(({ tiles }) => tiles));
  changed.groups.forEach(({ tiles }, i) => {
    expect(tiles).toBe(design.groups[i]?.tiles);
  });
});

test('clearing the canvas keeps the palette, the settings and the crop switch', () => {
  const { design } = openCorpus('gallery/foliage_colored');
  const cleared = mustRun(design, { kind: 'clearCanvas' }, newId);
  expect(cleared).toEqual({
    ...design,
    groups: [],
    colors: [],
    crop: { enabled: design.crop.enabled, points: [] },
  });
});

test('settings are changed one by one', () => {
  const settings = mustRun(EMPTY_DESIGN, { kind: 'setSettings', settings: { thickness: 7 } }, newId);
  expect(settings).toEqual({ ...EMPTY_DESIGN, settings: { ...DEFAULT_SETTINGS, thickness: 7 } });
});

test('a definition whose id is taken gets a new one', () => {
  const design = twoTiles();
  const def = defined(design.palette[0], 'definition');
  const added = mustRun(design, { kind: 'addTileDef', def }, newId);
  expect(added.palette).toHaveLength(3);
  expect(added.palette[2]).toEqual({ ...def, id: added.palette[2]?.id });
});

test('says so when something does not exist', () => {
  const design = twoTiles();
  const group = groupId('gone');
  const def = tileDefId('gone');
  const edge = { tile: tileId('gone'), edge: edgeIndex(0, 3) };
  const missingEdge = { tile: tileAt(design, 0, 0).id, edge: edgeIndex(4, 6) };
  const real = edgeAt(design, [0, 0, 0]);
  const commands: Command[] = [
    { kind: 'duplicateTileDef', def },
    { kind: 'deleteTileDef', def },
    { kind: 'setMotifs', motifs: [{ def, motif: star }] },
    { kind: 'placeTile', def, at: identity() },
    { kind: 'transformGroup', group, toCanvas: identity() },
    { kind: 'bringToFront', group },
    { kind: 'copyGroup', group },
    { kind: 'deleteGroup', group },
    { kind: 'breakEdge', edge },
    { kind: 'breakEdge', edge: missingEdge },
    { kind: 'joinEdges', fixed: edge, moving: real },
    { kind: 'joinEdges', fixed: real, moving: missingEdge },
    { kind: 'linkEdges', link: { a: edge, b: real } },
    { kind: 'linkEdges', link: { a: real, b: missingEdge } },
    { kind: 'joinEdges', fixed: real, moving: { def, edge: edge.edge } },
    {
      kind: 'joinEdges',
      fixed: real,
      moving: { def: defAt(design, 0), edge: missingEdge.edge },
    },
  ];
  for (const command of commands) expect(refused(design, command), command.kind).toBe('notFound');
});

test('bringing a group to the front changes the order and nothing else', () => {
  const design = twoTiles();
  const [first, second] = design.groups;
  const swapped = mustRun(design, { kind: 'bringToFront', group: defined(first, 'group').id }, newId);
  expect(swapped).toEqual({ ...design, groups: [second, first] });
  // No undo step for one that is there already.
  expect(mustRun(design, { kind: 'bringToFront', group: defined(second, 'group').id }, newId)).toBe(design);
});
