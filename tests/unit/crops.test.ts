// A crop belongs to one group and stays in its place there, whatever happens to the tiles.
import { describe, expect, test } from 'vitest';
import { defined, edgeIndex, type GroupId } from '../../src/core/brand.ts';
import type { Command } from '../../src/core/commands/command.ts';
import { execute } from '../../src/core/commands/execute.ts';
import { seamFor } from '../../src/core/commands/seam.ts';
import { cropOf } from '../../src/core/crop/crop.ts';
import { cropSpots } from '../../src/core/crop/cropSpots.ts';
import { apply, compose, rotation, translation } from '../../src/core/geometry/space.ts';
import { distance } from '../../src/core/geometry/vector.ts';
import type { Crop, Design, EdgeRef } from '../../src/core/model/design.ts';
import { type DesignIndex, indexDesign } from '../../src/core/model/designIndex.ts';
import { shapeEdges } from '../../src/core/model/shape.ts';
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

const off = (crop: Crop | null): Crop | null => crop && { ...crop, isOn: false };
/** With all crops turned on. */
const switchedOn = (design: Design): Design =>
  design.groups.reduce(
    (now, { crop }, g) => (crop ? all(now, setCrop(now, g, { ...crop, isOn: true })) : now),
    design,
  );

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
    const crop = off(cropAt(settled, 0));
    expect(broken.groups.map((group) => group.crop)).toEqual([crop, crop]);
    const alone = indexDesign(broken).tile(corner.tile).group;
    expect(alone.tiles).toHaveLength(1);
    const left = all(broken, { kind: 'deleteGroup', group: alone.id });
    expect(cropAt(left, 0)).toEqual(crop);
    // In the legacy app, a triangle of 40 strips was left of the 50.
    expect(stripCounts(switchedOn(left))[0]).toBeGreaterThan(44);
  });

  test('also in a part that has nothing inside', () => {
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
    expect(parts.map(({ crop }) => crop?.isOn)).toEqual([false, false]);
    // So it is there again if that part is the larger one and gets the other one back.
    const partner = defined(index.partner(edge), 'partner').edge;
    for (const [fixed, moving] of [
      [edge, partner],
      [partner, edge],
    ] as const) {
      const again = all(broken, { kind: 'joinEdges', fixed, moving });
      expect(again.groups.filter(({ crop }) => crop)).toHaveLength(1);
      expect(stripCounts(switchedOn(again)).toSorted()).toEqual(stripCounts(design).toSorted());
    }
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
    expect(cropAt(measured, 0)).toEqual(off(cropAt(settled, 0)));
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
    expect(lengths(switchedOn(exact), again)).toEqual(lengths(settled, 0));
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
    [false, true, 'turnedOff'],
    [true, true, 'oneIsLeft'],
    [true, false, 'noneIsLeft'],
    [false, false, null],
  ] as const)('small cropped: %s, large cropped: %s', (isSmall, isLarge, change) => {
    const design = together(small(isSmall), large(isLarge));
    for (const moving of [0, 1] as const) {
      const { value, cropChange } = joined(design, moving);
      expect(value.groups).toHaveLength(1);
      expect(cropAt(value, 0)?.isOn).toBe(isLarge ? false : undefined);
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
    expect(joined(design, 1)).toMatchObject({ cropChange: 'turnedOff' });
    expect(cropAt(joined(design, 1).value, 0)).toEqual(off(cropAt(design, 0)));
  });
});

describe('changing tiles turns a crop off, and says so once', () => {
  const outcome = (design: Design, command: Command) => {
    const done = execute(design, command, newId);
    if (!done.ok) throw new Error(done.error.kind);
    return done;
  };
  /** How many strips have which color. */
  const stripsByColor = (design: Design) => {
    const colors = shownStrips(design).map(({ color }) => color);
    return [null, ...design.colors.map(({ color }) => color)].map((color) => [
      color,
      colors.filter((other) => other === color).length,
    ]);
  };

  test.each([
    ...['gallery/festival_colored', 'gallery/fireworks_colored', 'gallery/foliage_colored'],
    ...['gallery/girih_i_colored', 'gallery/lucky_7_colored', 'gallery/whirlpool_colored'],
    ...['gallery/medallion', 'gallery/nebula', 'old/octamania'],
  ])('%s can be taken apart anywhere and put together again, and then has the crop as before', (name) => {
    const settled = settleColors(openExact(name));
    const index = indexDesign(settled);
    const joins = index.joins(groupAt(settled, 0));
    const before = stripsByColor(settled);
    const sizes = new Set<number>();
    for (const { a, b } of joins.filter((_, i) => i % Math.ceil(joins.length / 4) === 0)) {
      const seam = defined(seamFor(index, { edges: [a] }) ?? undefined, 'seam');
      const edges = seam.joins.map((join) => join.a);
      for (const command of [
        { kind: 'breakEdge', edge: a } as const,
        { kind: 'breakSeam', edges } as const,
      ]) {
        const { value: broken, cropChange } = outcome(settled, command);
        expect(cropChange).toBe('turnedOff');
        expect(broken.groups.every(({ crop }) => crop?.isOn === false)).toBe(true);
        if (broken.groups.length !== 2) continue;
        sizes.add(Math.min(...broken.groups.map(({ tiles }) => tiles.length)));
        for (const [fixed, moving] of [
          [a, b],
          [b, a],
        ] as const) {
          const again = outcome(broken, { kind: 'joinEdges', fixed, moving, mayOverlap: true });
          // It is off already.
          expect(again.cropChange).toBeNull();
          expect(again.value.groups).toHaveLength(1);
          expect(stripsByColor(switchedOn(again.value))).toEqual(before);
        }
      }
    }
    // Small parts and large ones.
    expect(sizes.size).toBeGreaterThan(1);
  });

  test('a tile that is joined somewhere else leaves the crop of the others where it is', () => {
    const settled = settleColors(festival);
    const corner = cornerTile(settled);
    const broken = all(settled, { kind: 'breakEdge', edge: corner });
    const index = indexDesign(broken);
    const { group } = index.tile(corner.tile);
    const others = defined(
      broken.groups.find(({ id }) => id !== group.id),
      'group',
    );
    const [was] = freeEdgesOf(index, others.id).filter((edge) => {
      const partner = indexDesign(settled).partner(edge);
      return partner?.edge.tile === corner.tile;
    });
    const elsewhere = freeEdgesOf(index, others.id).flatMap((fixed) =>
      fixed.tile === was?.tile
        ? []
        : freeEdgesOf(index, group.id).flatMap((moving) => {
            const done = execute(broken, { kind: 'joinEdges', fixed, moving }, newId);
            return done.ok ? [done] : [];
          }),
    );
    expect(elsewhere.length).toBeGreaterThan(10);
    for (const { value, cropChange } of elsewhere) {
      expect(cropChange).toBeNull();
      expect(cropAt(value, 0)?.corners).toHaveLength(4);
      expect(cropAt(value, 0)?.isOn).toBe(false);
    }
  });

  test('a new tile from the palette does it too, but not one that is only put on the canvas', () => {
    const settled = settleColors(festival);
    const index = indexDesign(settled);
    const def = defined(settled.palette[0], 'tile').id;
    const placed = outcome(settled, { kind: 'placeTile', def, at: translation(5000, 0) });
    expect(placed.cropChange).toBeFalsy();
    expect(cropAt(placed.value, 0)).toBe(cropAt(settled, 0));
    const joined = freeEdgesOf(index, groupAt(settled, 0)).flatMap((fixed) => {
      const done = execute(
        settled,
        { kind: 'joinEdges', fixed, moving: { def, edge: edgeIndex(0, 3) } },
        newId,
      );
      return done.ok ? [done] : [];
    });
    const [first] = joined;
    expect(first?.cropChange).toBe('turnedOff');
    expect(first && cropAt(first.value, 0)).toEqual(off(cropAt(settled, 0)));
  });

  test('other groups stay cropped', () => {
    const settled = settleColors(festival);
    const copied = all(settled, { kind: 'copyGroup', group: groupAt(settled, 0) });
    const broken = all(copied, { kind: 'breakEdge', edge: cornerTile(settled) });
    expect(broken.groups.map(({ crop }) => crop?.isOn)).toEqual([false, true, false]);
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

  test('a cropped and a linked one can be joined, which turns the crop off for good', () => {
    const def = defined(net.palette[0], 'tile').id;
    const placed = all(net, { kind: 'placeTile', def, at: translation(5000, 0) });
    const large = placed.groups.reduce((a, b) => (b.tiles.length > a.tiles.length ? b : a));
    const linked = indexDesign(placed).links(large.id).length;
    expect(linked).toBeGreaterThan(0);
    const g = placed.groups.length - 1;
    const cropped = all(placed, setCrop(placed, g, triangle(placed, groupAt(placed, g))));
    const index = indexDesign(cropped);
    const joined = freeEdgesOf(index, large.id).flatMap((edge) =>
      freeEdgesOf(index, groupAt(cropped, g)).flatMap((one) =>
        [
          { fixed: edge, moving: one },
          { fixed: one, moving: edge },
        ].flatMap((edges) => {
          const done = execute(cropped, { kind: 'joinEdges', ...edges }, newId);
          return done.ok ? [done] : [];
        }),
      ),
    );
    expect(joined.length).toBeGreaterThan(0);
    for (const { value } of joined) {
      expect(value.links).toHaveLength(net.links.length);
      expect(value.groups.some((group) => cropOf(group))).toBe(false);
    }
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
