// A crop belongs to one group and stays in its place there, whatever happens to the tiles.
import { describe, expect, test } from 'vitest';
import { defined, degrees, edgeIndex, type GroupId, tileDefId } from '../../src/core/brand.ts';
import type { Command } from '../../src/core/commands/command.ts';
import { freeEdges } from '../../src/core/commands/edges.ts';
import { execute } from '../../src/core/commands/execute.ts';
import { cropOf } from '../../src/core/crop/crop.ts';
import { cropSpots } from '../../src/core/crop/cropSpots.ts';
import { apply, compose, invert, type Point, rotation, translation } from '../../src/core/geometry/space.ts';
import { distance, midpoint } from '../../src/core/geometry/vector.ts';
import { type Crop, type Design, type EdgeRef, EMPTY_DESIGN } from '../../src/core/model/design.ts';
import { allTiles, type DesignIndex, indexDesign } from '../../src/core/model/designIndex.ts';
import { shapeEdges } from '../../src/core/model/shape.ts';
import type { Motif, TileDef } from '../../src/core/model/tile.ts';
import { strandsIn } from '../../src/core/pattern/strandsIn.ts';
import { settleColors } from '../../src/core/trace/settleColors.ts';
import { traceDesign } from '../../src/core/trace/traceDesign.ts';
import { typedTileDef } from '../../src/core/typed/newTileDef.ts';
import { groupAt, mustRun, run } from '../support/commands.ts';
import { idSource, openExact } from '../support/compare.ts';
import { uncropped } from '../support/crops.ts';
import { shownStrips } from '../support/paint.ts';
import { expectSameAfterSaving } from '../support/savedFile.ts';
import { asOtherNet, stripsByStrands } from '../support/surfaces.ts';

const newId = idSource('new');
const all = (design: Design, ...commands: readonly Command[]): Design =>
  commands.reduce((now, command) => mustRun(now, command, newId), design);
const refusalOf = (design: Design, command: Command) => {
  const result = run(design, command, newId);
  return result.ok ? null : result.error.kind;
};

const cropAt = (design: Design, g: number): Crop | null => defined(design.groups[g], 'group').crop;
const stripCounts = (design: Design) => traceDesign(design).map(({ strips }) => strips.length);
/** A triangle through three spots of a group that are far apart. */
function triangle(design: Design, group: GroupId): Crop {
  const spots = cropSpots(indexDesign(design), group).map(({ at }) => at);
  const farthest = (from: (typeof spots)[number]) =>
    spots.reduce((best, at) => (distance(at, from) > distance(best, from) ? at : best));
  const a = farthest({ x: 1e6, y: 0 });
  const b = farthest(a);
  const c = spots.reduce((best, at) =>
    distance(at, a) + distance(at, b) > distance(best, a) + distance(best, b) ? at : best,
  );
  return { corners: [a, b, c], isOn: true };
}
const setCrop = (design: Design, g: number, crop: Crop | null): Command => ({
  kind: 'setCrop',
  group: groupAt(design, g),
  crop,
});

const HANKIN: Motif = { kind: 'hankin', angle: degrees(50), offset: 0 };
const festival = openExact('gallery/festival_colored');
const twoGroups = openExact('old/labyrinth_two_groups');

describe('setting a crop', () => {
  test('crops one group and none of the others', () => {
    const [before, other] = stripCounts(twoGroups);
    const design = all(twoGroups, setCrop(twoGroups, 0, triangle(twoGroups, groupAt(twoGroups, 0))));
    const [now, untouched] = stripCounts(design);
    expect(untouched).toBe(other);
    expect(now).not.toBe(before);
    expect(design.groups[1]).toBe(twoGroups.groups[1]);
    // The other one can have its own.
    const both = all(design, setCrop(design, 1, triangle(design, groupAt(design, 1))));
    expect(stripCounts(both)[0]).toBe(now);
    expect(stripCounts(both)[1]).not.toBe(other);
    expectSameAfterSaving(both);
  });

  test('turns it off and on again, with the same corners and strips', () => {
    const crop = defined(cropAt(festival, 0) ?? undefined, 'crop');
    const off = all(festival, setCrop(festival, 0, { ...crop, isOn: false }));
    expect(stripCounts(off)).toEqual(stripCounts(uncropped(festival)));
    expect(cropAt(off, 0)?.corners).toBe(crop.corners);
    const on = all(off, setCrop(off, 0, crop));
    expect(on.groups).toEqual(festival.groups);
    expect(stripsByStrands(on)).toEqual(stripsByStrands(settleColors(festival)));
  });

  test('gives the same design if nothing changes', () => {
    const settled = settleColors(festival);
    const { corners } = defined(cropAt(settled, 0) ?? undefined, 'crop');
    const turned = [...corners.slice(2), ...corners.slice(0, 2)].map((corner) => ({ ...corner }));
    expect(mustRun(settled, setCrop(settled, 0, { corners: turned, isOn: true }), newId)).toBe(settled);
    const plain = uncropped(twoGroups);
    expect(mustRun(plain, setCrop(plain, 0, null), newId)).toBe(plain);
  });

  test('takes any places and keeps the polygon around them', () => {
    const { corners } = triangle(twoGroups, groupAt(twoGroups, 0));
    const [a, b, c] = corners;
    if (!a || !b || !c) throw new Error('No triangle');
    const middle = { x: (a.x + b.x + c.x) / 3, y: (a.y + b.y + c.y) / 3 };
    const design = all(twoGroups, setCrop(twoGroups, 0, { corners: [middle, c, a, middle, b], isOn: true }));
    expect(new Set(cropAt(design, 0)?.corners)).toEqual(new Set(corners));
    for (const few of [[], [a], [a, b], [a, middle, a], [a, b, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }]]) {
      const isLine = new Set(few).size < 3 || few.length === 3;
      expect(isLine && refusalOf(twoGroups, setCrop(twoGroups, 0, { corners: few, isOn: true }))).toBe(
        'noCropArea',
      );
    }
  });
});

describe('a crop stays where it is in its group', () => {
  test('when that is moved, turned or copied', () => {
    const settled = settleColors(festival);
    const [group] = settled.groups;
    const { id, toCanvas } = defined(group, 'group');
    const place = compose(translation<'canvas'>(-320, 77), rotation<'canvas'>(2));
    const moved = all(settled, { kind: 'transformGroup', group: id, toCanvas: compose(place, toCanvas) });
    expect(moved.colors).toBe(settled.colors);
    expect(cropAt(moved, 0)).toBe(cropAt(settled, 0));
    expect(stripsByStrands(moved)).toEqual(stripsByStrands(settled));

    const copied = all(settled, { kind: 'copyGroup', group: id });
    const strips = (g: number) =>
      shownStrips(copied)
        .filter(({ group: { group: own } }) => own === groupAt(copied, g))
        .map(({ strip, color }) => [strip.lengths, strip.startsOver, color]);
    expect(strips(0)).toHaveLength(50);
    expect(strips(1)).toEqual(strips(0));
  });

  test('when a tile is broken off and deleted', () => {
    const settled = settleColors(festival);
    const corner = cornerTile(settled);
    const broken = all(settled, { kind: 'breakEdge', edge: corner });
    expect(broken.groups).toHaveLength(2);
    const crop = cropAt(settled, 0);
    // Both parts have it, because both have something inside.
    expect(broken.groups.map((group) => group.crop)).toEqual([crop, crop]);
    const alone = indexDesign(broken).tile(corner.tile).group;
    expect(alone.tiles).toHaveLength(1);
    const left = all(broken, { kind: 'deleteGroup', group: alone.id });
    expect(cropAt(left, 0)).toEqual(crop);
    // In the legacy app, a triangle of 40 strips was left of the 50.
    expect(stripCounts(left)[0]).toBeGreaterThan(44);
  });

  test('but goes from a part that has nothing inside', () => {
    const { groups } = twoGroups;
    const largest = groups[1]?.tiles.length === 91 ? 1 : 0;
    const index = indexDesign(twoGroups);
    const tiles = index.tiles(groupAt(twoGroups, largest));
    // Around the middle of the first tile, and far away from a tile at the border.
    const [first] = tiles;
    const { e: x, f: y } = defined(first, 'tile').toGroup;
    const corners = [
      { x: x - 5, y: y - 5 },
      { x: x - 5, y: y + 5 },
      { x: x + 5, y },
    ];
    const design = all(twoGroups, setCrop(twoGroups, largest, { corners, isOn: true }));
    const edge = freeCornerEdge(indexDesign(design), groupAt(design, largest), defined(first, 'tile').id);
    const broken = all(design, { kind: 'breakEdge', edge });
    const parts = broken.groups.filter(({ id }) => id !== groupAt(design, 1 - largest));
    const withFirst = parts.filter((part) => part.tiles.some(({ id }) => id === first?.id));
    expect(parts).toHaveLength(2);
    expect(parts.filter((part) => part.crop)).toEqual(withFirst);
  });

  test('when its group becomes measured, and exact again', () => {
    // A square with sides of 1.0189 fits an edge by less than a pixel, but no ring.
    const def = typedTileDef(
      { lengths: '[0.857*sqrt(sqrt(2)),1,0.857*sqrt(sqrt(2)),1]', angles: '[90,90,90,90]' },
      newId,
    );
    if (!def.ok) throw new Error('Refused');
    const settled = settleColors(festival);
    const with_ = all(settled, { kind: 'addTileDef', def: def.value });
    const index = indexDesign(with_);
    const free = index
      .tiles(groupAt(with_, 0))
      .flatMap(({ id, def: { shape } }) =>
        shapeEdges(shape).map((_, i, { length }): EdgeRef => ({ tile: id, edge: edgeIndex(i, length) })),
      )
      .find((edge) => !index.partner(edge));
    const fixed = defined(free, 'free edge');
    const measured = all(with_, {
      kind: 'joinEdges',
      fixed,
      moving: { def: def.value.id, edge: edgeIndex(1, 4) },
    });
    expect(measured.groups.map(({ kind }) => kind)).toEqual(['measured']);
    expect(cropAt(measured, 0)).toEqual(cropAt(settled, 0));
    // Turned within its own coordinates, as a group from a file can be.
    const exact = all(turnedInside(measured), { kind: 'breakEdge', edge: fixed });
    const again = exact.groups.findIndex(({ tiles }) => tiles.length > 1);
    expect(exact.groups[again]?.kind).toBe('exact');
    const spots = cropSpots(indexDesign(exact), groupAt(exact, again));
    const corners = defined(cropAt(exact, again) ?? undefined, 'crop').corners;
    expect(corners).toHaveLength(cropAt(settled, 0)?.corners.length ?? 0);
    for (const corner of corners) expect(spots.some((spot) => distance(spot.at, corner) < 1)).toBe(true);
    const lengths = (design: Design, g: number) =>
      traceDesign(design)
        .filter(({ group }) => group === groupAt(design, g))
        .flatMap(({ strips }) => strips.map((strip) => strip.lengths.flat().length))
        .sort((a, b) => a - b);
    expect(lengths(exact, again)).toEqual(lengths(settled, 0));
  });
});

describe('when two groups are joined, the larger one decides', () => {
  const small = (isCropped: boolean) => partOf(twoGroups, 11, isCropped);
  const large = (isCropped: boolean) => partOf(twoGroups, 91, isCropped);
  function partOf(design: Design, size: number, isCropped: boolean): Design {
    const group = defined(
      design.groups.find(({ tiles }) => tiles.length === size),
      'group',
    );
    return { ...design, groups: [{ ...group, crop: isCropped ? triangle(design, group.id) : null }] };
  }
  const together = (one: Design, other: Design): Design => ({
    ...one,
    groups: [...one.groups, ...other.groups],
  });
  /** The first pair of edges of the two groups that fit. */
  function joined(design: Design, moving: 0 | 1) {
    const index = indexDesign(design);
    const [stays, comes] = [1 - moving, moving].map((g) => freeEdgesOf(index, groupAt(design, g)));
    for (const fixed of stays ?? []) {
      for (const edge of comes ?? []) {
        const result = execute(design, { kind: 'joinEdges', fixed, moving: edge }, newId);
        if (result.ok) return result;
      }
    }
    throw new Error('Nothing fits');
  }

  test.each([
    [false, true, 'hidesTiles'],
    [true, true, 'oneIsLeft'],
    [true, false, 'noneIsLeft'],
    [false, false, null],
  ] as const)('small cropped: %s, large cropped: %s', (isSmall, isLarge, change) => {
    const design = together(small(isSmall), large(isLarge));
    for (const moving of [0, 1] as const) {
      const { value, cropChange } = joined(design, moving);
      expect(value.groups).toHaveLength(1);
      expect(cropAt(value, 0) !== null).toBe(isLarge);
      expect(cropChange).toBe(change);
      if (!isLarge) continue;
      // It lies on the tiles of the large group as before, wherever those have gone.
      const { id } = defined(design.groups[1]?.tiles[0], 'tile');
      const seen = (now: Design, g: number) => {
        const { toGroup } = indexDesign(now).tile(id);
        return (cropAt(now, g)?.corners ?? []).map((corner) =>
          distance(corner, apply(toGroup, { x: 0, y: 0 })).toFixed(6),
        );
      };
      expect(seen(value, 0).toSorted()).toEqual(seen(design, 1).toSorted());
    }
  });

  test('of two equally large ones, the one that stays', () => {
    const one = openExact('starter/hexagons');
    const copied = all(one, { kind: 'copyGroup', group: groupAt(one, 0) });
    const design = all(copied, setCrop(copied, 0, triangle(copied, groupAt(copied, 0))));
    expect(joined(design, 0)).toMatchObject({ cropChange: 'noneOfEqualIsLeft' });
    expect(cropAt(joined(design, 0).value, 0)).toBeNull();
    expect(joined(design, 1)).toMatchObject({ cropChange: 'hidesTiles' });
    expect(cropAt(joined(design, 1).value, 0)).toEqual(cropAt(design, 0));
  });
});

describe('what a join did to crops is only said if there is something to say', () => {
  const outcome = (
    design: Design,
    fixed: EdgeRef,
    moving: Extract<Command, { kind: 'joinEdges' }>['moving'],
  ) => {
    const joined = execute(design, { kind: 'joinEdges', fixed, moving }, newId);
    if (!joined.ok) throw new Error(joined.error.kind);
    return joined;
  };

  test.each(['gallery/festival_colored', 'gallery/lucky_7_colored', 'gallery/whirlpool_colored'])(
    'nothing if a part of %s is put back where it was, whichever part moves',
    (name) => {
      const settled = settleColors(openExact(name));
      const { edge, partner, broken } = withoutBorderTile(settled);
      for (const [fixed, moving] of [
        [edge, partner],
        [partner, edge],
      ] as const) {
        const { value, cropChange } = outcome(broken, fixed, moving);
        expect(cropChange).toBeNull();
        expect(stripsByColor(value)).toEqual(stripsByColor(settled));
      }
    },
  );

  /** How many strips have which color. */
  const stripsByColor = (design: Design) => {
    const colors = shownStrips(design).map(({ color }) => color);
    return [null, ...design.colors.map(({ color }) => color)].map((color) => [
      color,
      colors.filter((other) => other === color).length,
    ]);
  };
  /** Breaks off a single tile that the crop runs through. */
  function withoutBorderTile(design: Design) {
    const index = indexDesign(design);
    for (const { a: edge, b: partner } of index.joins(groupAt(design, 0))) {
      const broken = all(design, { kind: 'breakEdge', edge });
      const isSingle = broken.groups.some(({ tiles }) => tiles.length === 1);
      if (isSingle && broken.groups.every(({ crop }) => crop)) return { edge, partner, broken };
    }
    throw new Error('No such tile');
  }

  /** A square cropped to its left half, and one to the right of it. */
  function twoSquares(motif: Motif) {
    const square: TileDef = { id: tileDefId('square'), shape: { kind: 'regular', sides: 4 }, motif: HANKIN };
    const other: TileDef = { ...square, id: tileDefId('other'), motif };
    const placed = all(
      { ...EMPTY_DESIGN, palette: [square, other] },
      { kind: 'placeTile', def: square.id, at: translation(0, 0) },
      { kind: 'placeTile', def: other.id, at: translation(200, 0) },
    );
    const index = indexDesign(placed);
    const [one, two] = allTiles(index).map((tile) => ({
      tile,
      middle: apply(index.toCanvas(tile), { x: 0, y: 0 }),
    }));
    /** The edge of a tile that faces a place on the canvas. */
    const facing = (side: typeof one, x: number): EdgeRef => {
      const { tile, middle } = defined(side, 'tile');
      const lines = shapeEdges(tile.def.shape);
      const far = lines.map((line) =>
        distance(apply(index.toCanvas(tile), midpoint(line)), { x: middle.x + x, y: 0 }),
      );
      return { tile: tile.id, edge: edgeIndex(far.indexOf(Math.min(...far)), lines.length) };
    };
    const cropped = (right: number, topRight = right): Design => {
      const { toCanvas } = indexDesign(placed).group(groupAt(placed, 0));
      const corners: readonly Point<'canvas'>[] = [
        { x: -30, y: -30 },
        { x: -30, y: 30 },
        { x: right, y: 30 },
        { x: topRight, y: -30 },
      ];
      const crop = { corners: corners.map((corner) => apply(invert(toCanvas), corner)), isOn: true };
      return all(placed, setCrop(placed, 0, crop));
    };
    return { cropped, right: facing(one, 25), left: facing(two, -25), other };
  }

  test('that the crop hides tiles which could be seen before, but not if it leaves a part of each', () => {
    const { cropped, right, left } = twoSquares(HANKIN);
    expect(stripCounts(cropped(0)).every((count) => count > 0)).toBe(true);
    const { value, cropChange } = outcome(cropped(0), right, left);
    expect(cropChange).toBe('hidesTiles');
    const index = indexDesign(value);
    const [traced] = traceDesign(value);
    expect(index.tiles(groupAt(value, 0)).map(({ id }) => traced?.strands.get(id)?.length === 0)).toEqual([
      false,
      true,
    ]);
    expect(outcome(cropped(40), right, left).cropChange).toBeNull();
  });

  test('that it hides all strands of a tile, although it leaves a corner of the tile', () => {
    const { cropped, right, left } = twoSquares(HANKIN);
    // At the edge between the two, the crop is at x = 25 where y is -17. Strands of the second one begin at 0.
    const { value, cropChange } = outcome(cropped(-10, 35), right, left);
    const [traced] = traceDesign(value);
    expect([...defined(traced, 'group').strands.values()].map(({ length }) => length > 0)).toEqual([
      true,
      false,
    ]);
    expect(cropChange).toBe('hidesTiles');
  });

  test('nothing about an inferred tile that had no strands before', () => {
    // Steep enough for strands that turn around a corner within the inferred tile.
    const steep: Motif = { kind: 'hankin', angle: degrees(75), offset: 0 };
    const square: TileDef = { id: tileDefId('square'), shape: { kind: 'regular', sides: 4 }, motif: steep };
    const inferred: TileDef = { ...square, id: tileDefId('inferred'), motif: { kind: 'infer' } };
    const edgeNear = (design: Design, x: number, y: number): EdgeRef => {
      const index = indexDesign(design);
      const middleOf = ({ ref: { tile }, line }: ReturnType<typeof freeEdges>[number]) =>
        apply(index.tile(tile).group.toCanvas, midpoint(line));
      const edges = freeEdges(index, allTiles(index));
      return edges.reduce((a, b) =>
        distance(middleOf(b), { x, y }) < distance(middleOf(a), { x, y }) ? b : a,
      ).ref;
    };
    /** Puts a tile somewhere else, and joins it to the edge that is at a place. */
    const add = (design: Design, { id }: TileDef, x: number, y: number) => {
      const apart = all(design, { kind: 'placeTile', def: id, at: translation(1000, 0) });
      return { apart, fixed: edgeNear(apart, x, y), moving: edgeNear(apart, 1000, 25) };
    };
    // Three squares around a corner, and the inferred one that fills it. It gets strands from the two beside it.
    const first = all(
      { ...EMPTY_DESIGN, palette: [square, inferred] },
      { kind: 'placeTile', def: square.id, at: translation(0, 0) },
    );
    const corner = [
      [25, 0],
      [0, 25],
    ].reduce((design, [x = 0, y = 0]) => {
      const { apart, fixed, moving } = add(design, square, x, y);
      return all(apart, { kind: 'joinEdges', fixed, moving });
    }, first);
    const { toCanvas } = indexDesign(corner).group(groupAt(corner, 0));
    const corners = [
      { x: -30, y: -30 },
      { x: -30, y: 25 },
      { x: 25, y: 25 },
      { x: 25, y: -30 },
    ].map((at: Point<'canvas'>) => apply(invert(toCanvas), at));
    const cropped = all(corner, setCrop(corner, 0, { corners, isOn: true }));
    const { apart, fixed, moving } = add(cropped, inferred, 50, 25);
    const { value, cropChange } = outcome(apart, fixed, moving);
    const last = defined(allTiles(indexDesign(value)).at(-1), 'tile').id;
    expect(strandsIn(indexDesign(apart)).of(last).strands).toEqual([]);
    expect(strandsIn(indexDesign(value)).of(last).strands.length).toBeGreaterThan(0);
    expect(traceDesign(value)[0]?.strands.get(last)).toEqual([]);
    expect(cropChange).toBeNull();
  });

  test('nothing if the tile has no strands, or is a new one from the palette', () => {
    const { cropped, right, left } = twoSquares({ kind: 'none' });
    expect(outcome(cropped(0), right, left).cropChange).toBeNull();
    const { cropped: again, right: fixed, other } = twoSquares(HANKIN);
    expect(outcome(again(0), fixed, { def: other.id, edge: edgeIndex(0, 4) }).cropChange).toBeNull();
  });
});

describe('a group has a crop that is on, or links, but never both', () => {
  const net = asOtherNet(openExact('gallery/garden'));
  const [link] = net.links;
  const { a, b } = defined(link, 'link');
  const crop = triangle(net, groupAt(net, 0));

  test('so a linked group can only get one that is off', () => {
    expect(refusalOf(net, setCrop(net, 0, crop))).toBe('croppedAndLinked');
    const off = all(net, setCrop(net, 0, { ...crop, isOn: false }));
    expect(refusalOf(off, setCrop(off, 0, crop))).toBe('croppedAndLinked');
    expect(cropAt(all(off, setCrop(off, 0, null)), 0)).toBeNull();
  });

  test('a cropped group can’t be linked, unless the crop is off', () => {
    const apart: Design = { ...net, links: [] };
    for (const g of [0, 1]) {
      const own = triangle(apart, groupAt(apart, g));
      const cropped = all(apart, setCrop(apart, g, own));
      expect(refusalOf(cropped, { kind: 'linkEdges', link: { a, b } })).toBe('croppedAndLinked');
      const off = all(cropped, setCrop(cropped, g, { ...own, isOn: false }));
      expect(all(off, { kind: 'linkEdges', link: { a, b } }).links).toEqual([{ a, b }]);
    }
  });

  test('a cropped and a linked one can’t be joined, whichever stays', () => {
    const def = defined(net.palette[0], 'tile').id;
    const placed = all(net, { kind: 'placeTile', def, at: translation(5000, 0) });
    const g = placed.groups.length - 1;
    const cropped = all(placed, setCrop(placed, g, triangle(placed, groupAt(placed, g))));
    const index = indexDesign(cropped);
    const single = freeEdgesOf(index, groupAt(cropped, g));
    const answers = freeEdgesOf(index, groupAt(cropped, 0)).flatMap((edge) =>
      single.flatMap((one) => [
        refusalOf(cropped, { kind: 'joinEdges', fixed: edge, moving: one }),
        refusalOf(cropped, { kind: 'joinEdges', fixed: one, moving: edge }),
      ]),
    );
    expect(answers).toContain('croppedAndLinked');
    // Not a single pair of edges can be joined.
    expect(answers).not.toContain(null);
  });

  test('a file that has both opens with both, and either can be taken away', () => {
    const both: Design = {
      ...net,
      groups: net.groups.map((group, g) => (g === 0 ? { ...group, crop } : group)),
    };
    const opened = expectSameAfterSaving(settleColors(both));
    expect(opened.links).toHaveLength(net.links.length);
    expect(cropOf(defined(opened.groups[0], 'group'))).not.toBeNull();
    expect(cropAt(all(opened, setCrop(opened, 0, null)), 0)).toBeNull();
    const [first] = opened.links;
    const fewer = all(opened, { kind: 'breakEdge', edge: defined(first, 'link').a });
    expect(fewer.links).toHaveLength(net.links.length - 1);
  });
});

test('what a crop cuts out of a strip and no slit holds is no strip, but keeps its color for later', () => {
  const settled = settleColors(openExact('gallery/lucky_7_colored'));
  const whole = all(settled, setCrop(settled, 0, null));
  const index = indexDesign(whole);
  const group = groupAt(whole, 0);
  const [traced] = traceDesign(whole);
  const { strands } = defined(traced, 'group');
  let loose = 0;
  // Tiny crops around the first corners of some strands.
  for (const [tile, own] of [...strands].slice(0, 40)) {
    const at = apply(index.tile(tile).toGroup, defined(own[0]?.vertices[1], 'corner'));
    const corners = [
      { x: at.x - 9, y: at.y - 7 },
      { x: at.x - 9, y: at.y + 7 },
      { x: at.x + 9, y: at.y + 1 },
    ];
    const cut = all(whole, { kind: 'setCrop', group, crop: { corners, isOn: true } });
    const pieces = defined(traceDesign(cut)[0], 'group');
    for (const { lengths, extended } of pieces.strips) {
      expect(extended.start || extended.end || lengths.some((segment) => segment.length > 1)).toBe(true);
    }
    const inStrips = pieces.strips.reduce((sum, { path }) => sum + path.length, 0);
    loose += [...pieces.strands.values()].flat().length - inStrips;
    const off = all(cut, { kind: 'setCrop', group, crop: null });
    expect(stripsByStrands(off)).toEqual(stripsByStrands(whole));
  }
  expect(loose).toBeGreaterThan(20);
});

const freeEdgesOf = (index: DesignIndex, group: GroupId): readonly EdgeRef[] =>
  index
    .tiles(group)
    .flatMap(({ id, def: { shape } }) =>
      shapeEdges(shape).map((_, i, { length }): EdgeRef => ({ tile: id, edge: edgeIndex(i, length) })),
    )
    .filter((edge) => !index.partner(edge));

/** A joined edge of a tile that breaks off alone and has a corner of the crop in it. */
function cornerTile(design: Design): EdgeRef {
  const index = indexDesign(design);
  const [group] = design.groups;
  const { id, crop } = defined(group, 'group');
  for (const corner of crop?.corners ?? []) {
    const tile = index.tiles(id).find(({ toGroup }) => distance(apply(toGroup, { x: 0, y: 0 }), corner) < 1);
    if (!tile) continue;
    for (const join of index.joins(id)) {
      const edge = [join.a, join.b].find((end) => end.tile === tile.id);
      if (!edge) continue;
      const broken = mustRun(design, { kind: 'breakEdge', edge }, idSource('try'));
      if (indexDesign(broken).tile(tile.id).group.tiles.length === 1) return edge;
    }
  }
  throw new Error('No tile at a corner');
}

/** A joined edge of the tile that is the farthest away from another one. */
function freeCornerEdge(index: DesignIndex, group: GroupId, from: EdgeRef['tile']): EdgeRef {
  const middle = (tile: EdgeRef['tile']) => apply(index.tile(tile).toGroup, { x: 0, y: 0 });
  const joined = index.joins(group).flatMap(({ a, b }) => [a, b]);
  return joined.reduce((best, edge) =>
    distance(middle(edge.tile), middle(from)) > distance(middle(best.tile), middle(from)) ? edge : best,
  );
}

/** The same picture, but the coordinates of the group are turned and moved. */
function turnedInside(design: Design): Design {
  const by = compose(translation<'group'>(333, -71), rotation<'group'>(0.7));
  const back = compose(rotation<'group'>(-0.7), translation<'group'>(-333, 71));
  return {
    ...design,
    groups: design.groups.map((group) => {
      if (group.kind !== 'measured') return group;
      return {
        ...group,
        toCanvas: compose(group.toCanvas, back),
        tiles: group.tiles.map((tile) => ({ ...tile, toGroup: compose(by, tile.toGroup) })),
        crop: group.crop && { ...group.crop, corners: group.crop.corners.map((corner) => apply(by, corner)) },
      };
    }),
  };
}
