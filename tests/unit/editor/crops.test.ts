import { beforeEach, describe, expect, test } from 'vitest';
import { colorGroupId, defined, type HexColor, hexColor } from '../../../src/core/brand.ts';
import type { Command } from '../../../src/core/commands/command.ts';
import { freeEdges } from '../../../src/core/commands/edges.ts';
import type { ColorGroup, Design } from '../../../src/core/model/design.ts';
import { indexDesign } from '../../../src/core/model/designIndex.ts';
import { mmOnPaper } from '../../../src/core/trace/paper.ts';
import { namedStrips } from '../../../src/core/trace/recolor.ts';
import { settleColors } from '../../../src/core/trace/settleColors.ts';
import { traceDesign } from '../../../src/core/trace/traceDesign.ts';
import { changeCrop, switchCrops } from '../../../src/editor/actions/crop.ts';
import { editorStore } from '../../../src/editor/store/editorStore.ts';
import { countStrips, cropSwitch, pieceWith, switchedCrops } from '../../../src/editor/tracing/crops.ts';
import { stripViewOf } from '../../../src/editor/tracing/stripView.ts';
import { groupAt, mustRun } from '../../support/commands.ts';
import { idSource, openExact } from '../../support/compare.ts';

const newId = idSource('new');
const now = () => editorStore.getState();
const all = (design: Design, ...commands: readonly Command[]): Design =>
  commands.reduce((before, command) => mustRun(before, command, newId), design);
const colorsOf = (design: Design) => stripViewOf(design).strips.map(({ color }) => color);
const cropsOf = ({ groups }: Design) => groups.map(({ crop }) => crop?.isOn ?? null);

const COLORS = ['#F44336', '#2196F3', '#4CAF50'].map((code): HexColor => defined(hexColor(code), 'color'));
/** The strips take turns in having three colors. */
function painted(design: Design): Design {
  const strips = traceDesign(design).flatMap(namedStrips);
  const colors = COLORS.map(
    (color, i): ColorGroup => ({
      id: colorGroupId(color),
      color,
      strips: strips.filter((_, s) => s % COLORS.length === i).map(({ strands }) => strands),
    }),
  );
  return all(design, { kind: 'setColors', colors });
}

const festival = openExact('gallery/festival');
/** Two copies, each with the crop. */
const twoCrops = all(festival, { kind: 'copyGroup', group: groupAt(festival, 0) });
/** The first of them can't be cropped, because two of its edges are linked. */
function withLink(): Design {
  const crop = defined(twoCrops.groups[0]?.crop ?? undefined, 'crop');
  const group = groupAt(twoCrops, 0);
  const off = all(twoCrops, { kind: 'setCrop', group, crop: { ...crop, isOn: false } });
  const index = indexDesign(off);
  const [a, b] = freeEdges(index, index.tiles(group)).map(({ ref }) => ref);
  return all(off, { kind: 'linkEdges', link: { a: defined(a, 'edge'), b: defined(b, 'edge') } });
}

describe('the switch for crops', () => {
  beforeEach(() => now().open(festival, 'festival'));

  test('is about all groups, and one undo step', () => {
    now().open(twoCrops, 'two');
    expect(cropSwitch(now().design)).toEqual({ isOn: true, isMixed: false });
    switchCrops(false);
    expect(cropsOf(now().design)).toEqual([false, false]);
    expect(cropSwitch(now().design)).toEqual({ isOn: false, isMixed: false });
    expect(now().past).toHaveLength(1);
    now().undo();
    expect(cropsOf(now().design)).toEqual([true, true]);
  });

  test('says if only some crops are on, and brings back exactly those', () => {
    const [first, second] = [groupAt(twoCrops, 0), groupAt(twoCrops, 1)];
    now().open(all(twoCrops, ...switchedCrops(twoCrops, false, second)), 'one of two');
    expect(cropSwitch(now().design)).toEqual({ isOn: true, isMixed: true });
    switchCrops(false);
    expect(cropsOf(now().design)).toEqual([false, false]);
    switchCrops(true);
    expect(cropsOf(now().design)).toEqual([true, false]);
    // Turning one on isn't the other way round of turning all off.
    now().open(all(twoCrops, ...switchedCrops(twoCrops, false, first)), 'the other one');
    switchCrops(true, first);
    expect(cropsOf(now().design)).toEqual([true, true]);
    switchCrops(false);
    expect(cropsOf(now().design)).toEqual([false, false]);
  });

  test('isn’t there without a crop', () => {
    expect(
      cropSwitch(all(festival, { kind: 'setCrop', group: groupAt(festival, 0), crop: null })),
    ).toBeNull();
  });

  test('costs no paint, however long someone looks at the design without the crop', () => {
    now().open(painted(openExact('gallery/lucky_7')), 'lucky_7');
    const { design } = now();
    const there = all(design, ...switchedCrops(design, false));
    // Without this, the pieces that belong together for a moment would have the same color afterwards.
    expect(colorsOf(all(there, ...switchedCrops(there, true)))).not.toEqual(colorsOf(design));
    switchCrops(false);
    now().setMode('strips');
    now().raise(groupAt(design, 0));
    now().markSaved();
    switchCrops(true);
    expect(colorsOf(now().design)).toEqual(colorsOf(design));
    expect(cropsOf(now().design)).toEqual([true]);
    // Nothing is left to undo.
    expect(now().past).toHaveLength(0);
  });

  test('keeps what was done in between', () => {
    switchCrops(false);
    const def = defined(festival.palette[0], 'tile').id;
    now().run({ kind: 'placeTile', def, at: { a: 1, b: 0, c: 0, d: 1, e: 2000, f: 0 } });
    switchCrops(true);
    expect(now().design.groups).toHaveLength(2);
    expect(cropsOf(now().design)).toEqual([true, null]);
    expect(now().past).toHaveLength(3);
    // It comes back in the same place.
    expect(now().design.groups[0]?.crop).toEqual(festival.groups[0]?.crop);
  });

  test('turns on what it can, and says why if that is nothing', () => {
    const linked = withLink();
    now().open(all(linked, ...switchedCrops(linked, false)), 'linked');
    switchCrops(true);
    expect(cropsOf(now().design)).toEqual([false, true]);
    now().open(all(now().design, { kind: 'deleteGroup', group: groupAt(linked, 1) }), 'linked');
    switchCrops(true);
    expect(cropsOf(now().design)).toEqual([false]);
    expect(now().notice?.isRefusal).toBe(true);
  });
});

test('a break says that it turned the crop off, until the next change', () => {
  now().open(settleColors(openExact('gallery/festival_colored')), 'festival');
  const { design } = now();
  const breakOne = () => {
    const index = indexDesign(now().design);
    const [join] = now().design.groups.flatMap(({ id }) => index.joins(id));
    expect(now().run({ kind: 'breakEdge', edge: defined(join, 'join').a }).ok).toBe(true);
  };
  breakOne();
  expect(now().notice?.text).toMatch(/^The crop was turned off/);
  expect(cropSwitch(now().design)).toEqual({ isOn: false, isMixed: false });
  switchCrops(true);
  expect(now().notice).toBeNull();
  switchCrops(false);
  // There is nothing to say about one that is off already.
  breakOne();
  expect(now().notice).toBeNull();
  for (let step = 0; step < 2; step++) now().undo();
  expect(now().design).toEqual(design);
});

test('strips are counted with and without crops', () => {
  const count = (design: Design, isOn: boolean) =>
    countStrips(design, new Map(switchedCrops(design, isOn).map(({ group, crop }) => [group, crop])));
  expect(count(festival, false)).toBe(78);
  const off = all(festival, ...switchedCrops(festival, false));
  expect(count(off, true)).toBe(50);
  expect(count(twoCrops, false)).toBe(156);
  expect(countStrips(twoCrops, new Map([[groupAt(twoCrops, 1), null]]))).toBe(128);
});

test('the tool counts the strips of a group and measures it, whatever other groups there are', () => {
  const id = groupAt(twoCrops, 1);
  const corners = defined(twoCrops.groups[1]?.crop ?? undefined, 'crop').corners;
  const mm = (piece: ReturnType<typeof pieceWith>) =>
    piece.size && mmOnPaper(piece.size.length, twoCrops.settings).toFixed(1);
  const cropped = pieceWith(twoCrops, id, corners);
  expect([cropped.strips, mm(cropped)]).toEqual([50, '217.6']);
  const whole = pieceWith(twoCrops, id, null);
  expect([whole.strips, mm(whole)]).toEqual([78, '275.1']);
  const nowhere = corners.map(({ x, y }) => ({ x: x + 5000, y }));
  expect(pieceWith(twoCrops, id, nowhere)).toEqual({ strips: 0, size: null });
});

describe('"Change crop"', () => {
  const inHand = () => {
    const { mode, design } = now();
    return mode.kind === 'crop' ? design.groups.findIndex(({ id }) => id === mode.group) : null;
  };

  test('is about the selected group if that is cropped, and otherwise about one that is', () => {
    const second = groupAt(twoCrops, 1);
    now().open(twoCrops, 'two');
    now().select({ kind: 'group', group: second });
    changeCrop();
    expect(inHand()).toBe(1);

    now().open(all(twoCrops, { kind: 'setCrop', group: groupAt(twoCrops, 0), crop: null }), 'one');
    changeCrop();
    expect(inHand()).toBe(1);
    now().setMode('tiles');
    now().select({ kind: 'group', group: groupAt(twoCrops, 0) });
    changeCrop();
    expect(inHand()).toBe(1);
  });
});
