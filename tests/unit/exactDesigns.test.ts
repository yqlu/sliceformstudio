// Which of the recorded designs get exact positions, and that nothing else about them changes.
import { describe, expect, test } from 'vitest';
import { defined } from '../../src/core/brand.ts';
import { cropPointPosition } from '../../src/core/crop/crop.ts';
import { ringOf } from '../../src/core/exact/cyclotomicRing.ts';
import { apply, rotation } from '../../src/core/geometry/space.ts';
import { distance } from '../../src/core/geometry/vector.ts';
import type { Design } from '../../src/core/model/design.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import { exactEdges } from '../../src/core/model/exactGroup.ts';
import { isKnown } from '../../src/core/model/exactShape.ts';
import { shapeVertices } from '../../src/core/model/shape.ts';
import type { TileDef } from '../../src/core/model/tile.ts';
import { validateDesign } from '../../src/core/model/validate.ts';
import { placeStrands } from '../../src/core/pattern/place.ts';
import { recognizeDesign } from '../../src/core/recognize/design.ts';
import type { MeasuredReason } from '../../src/core/recognize/group.ts';
import { groupAt, joinList, mustRun } from '../support/commands.ts';
import { idSource, openCorpus, openExact } from '../support/compare.ts';
import { DESIGNS, recordedDesign } from '../support/recordings.ts';

/**
 * The groups that keep measured positions, by their place in the design, and why: which tiles of the palette aren't
 * recognized, and by what. All other groups are exact.
 *
 * Both Altairs have pentagons and heptagons with angles like 105.89 and 127.05 degrees, which are no simple fractions.
 * The tiles of irregular_v02 were typed with rounded numbers and only nearly fit together: one has a side of 0.885
 * where others have 0.897.
 */
const MEASURED: Readonly<Record<string, Readonly<Record<number, readonly string[]>>>> = {
  'starter/altair': { 0: ['3 angles', '4 sides', '2 angles'] },
  'gallery/altair': { 0: ['3 angles', '4 sides', '2 angles'] },
  'extra/altair_colored': { 0: ['3 angles', '4 sides', '2 angles'] },
  'old/altair_v02': { 0: ['2 angles', '3 angles'] },
  'old/irregular_v02': { 0: ['2 angles', '5 angles', '6 sides'] },
};

/** px. How far the vertices of these designs move at most. In all others, that is less than 0.005. */
const MOVED: Readonly<Record<string, number>> = {
  // They have a tile with a side that was typed with 3 or 4 decimals and is a little longer or shorter now.
  'starter/57': 0.019,
  'gallery/medallion': 0.078,
  'old/irregular_v02': 0.031,
  'gallery/rampart': 0.01,
  'gallery/rampart_colored': 0.01,
};

function describeReason(reason: MeasuredReason, { palette }: Design): readonly string[] {
  if (reason.kind !== 'unknownShape') return [reason.kind];
  return reason.tiles.map(({ def, problem }) => `${palette.findIndex(({ id }) => id === def)} ${problem}`);
}

describe.each(DESIGNS)('%s', (name) => {
  const saved = openCorpus(name).design;
  const design = openExact(name);
  const recorded = recordedDesign(name);
  const index = indexDesign(design);

  test('gets exact positions, or there is a known reason', () => {
    const { measured } = recognizeDesign(saved);
    const reasons = design.groups.flatMap((group, g) => {
      const reason = measured.get(group.id);
      expect(group.kind).toBe(reason ? 'measured' : 'exact');
      return reason ? [[g, describeReason(reason, saved)]] : [];
    });
    const wanted = MEASURED[name] ?? {};
    expect(Object.fromEntries(reasons)).toEqual(wanted);
    // Every other tile has an exact shape, also in a group that is measured.
    const unknown = design.palette.flatMap(({ shape }, i) => (isKnown(shape) ? [] : [i]));
    expect(unknown).toEqual([...new Set(Object.values(wanted).flat().map(Number.parseFloat))].sort());
    expect(validateDesign(design)).toEqual([]);
    // Nothing is left to do.
    expect(recognizeDesign(design).design).toEqual(design);
  });

  test('has the recorded joins, and every planar one closes exactly', () => {
    design.groups.forEach((group, g) => {
      const tiles = index.tiles(group.id);
      const wanted = defined(recorded.groups[g], 'group').joins;
      const joins = index.joins(group.id).map(({ a, b, planar }) => {
        const ends = [a, b].map(({ tile, edge }) => [index.tile(tile).position, edge]);
        ends.sort(([t = 0, e = 0], [u = 0, f = 0]) => t - u || e - f);
        return JSON.stringify([ends, planar]);
      });
      expect(joins.sort()).toEqual(wanted.map(({ a, b, planar }) => JSON.stringify([[a, b], planar])).sort());

      if (group.kind !== 'exact') return;
      const ring = ringOf(group.ring.order);
      const edgeAt = ([t, e]: readonly [number, number]) => {
        const { tile, def } = defined(tiles[t], 'tile');
        if (!('vertex0' in tile) || !isKnown(def.shape)) throw new Error('Not exact');
        return defined(exactEdges(tile, def.shape, group.ring)[e], 'edge');
      };
      for (const { a, b, planar } of wanted) {
        const [one, other] = [edgeAt(a), edgeAt(b)];
        const closes = ring.equals(one.from, other.to) && ring.equals(one.to, other.from);
        expect(closes, `${a} and ${b}`).toBe(planar);
      }
    });
  });

  test('looks the same: no vertex moves far', () => {
    let farthest = 0;
    recorded.groups.forEach(({ transform, tiles }, g) => {
      const matrix = ([a, b, c, d, e, f]: typeof transform) => ({ a, b, c, d, e, f });
      const placed = index.tiles(defined(design.groups[g], 'group').id);
      tiles.forEach((tile, t) => {
        const mine = defined(placed[t], 'tile');
        const def = recorded.palette.find(({ polygonID }) => polygonID === tile.polygonID);
        // Version 0.2 palettes can lack a definition. Its shape is only in the file then.
        const vertices =
          def?.vertices.map(([x, y]) => ({ x, y })) ??
          shapeVertices(indexDesign(saved).def(mine.def.id).shape);
        const now = shapeVertices(mine.def.shape);
        expect(now).toHaveLength(vertices.length);
        vertices.forEach((vertex, v) => {
          const before = apply(matrix(transform), apply(matrix(tile.transform), vertex));
          const after = apply(index.toCanvas(mine), defined(now[v], 'vertex'));
          farthest = Math.max(farthest, Math.hypot(before.x - after.x, before.y - after.y));
        });
      });
    });
    const limit = MOVED[name] ?? 0.005;
    expect(farthest).toBeLessThan(limit);
    if (MOVED[name]) expect(farthest).toBeGreaterThan(0.9 * limit);
  });

  test('has the same tiles in the palette, turned the same way', () => {
    expect(design.palette.map(({ id, motif }) => ({ id, motif }))).toEqual(
      saved.palette.map(({ id, motif }) => ({ id, motif })),
    );
    design.palette.forEach((def, i) => {
      const before = defined(saved.palette[i], 'definition');
      const turned = ({ shape, turn }: TileDef) =>
        shapeVertices(shape).map((vertex) => apply(rotation<'tile'>(turn ?? 0), vertex));
      const [now, then] = [turned(def), turned(before)];
      now.forEach((vertex, v) => {
        expect(distance(vertex, defined(then[v], 'vertex')), `tile ${i} vertex ${v}`).toBeLessThan(0.1);
      });
    });
  });

  test('has crop points on the same corners', () => {
    expect(design.crop).toEqual(saved.crop);
    for (const point of design.crop.points) {
      const [now, before] = [index, indexDesign(saved)].map((either) => cropPointPosition(either, point));
      expect(distance(defined(now, 'point'), defined(before, 'point'))).toBeLessThan(MOVED[name] ?? 0.005);
    }
  });

  test('keeps strands that only one placed tile has', () => {
    const before = indexDesign(saved);
    for (const { id, tile, def } of saved.groups.flatMap((group) => before.tiles(group.id))) {
      const now = index.tile(id);
      expect(now.tile.ownStrands?.length).toBe(tile.ownStrands?.length);
      if (!tile.ownStrands || !now.tile.ownStrands) continue;
      const [old, own] = [
        placeStrands(def.shape, tile.ownStrands).map((strand) =>
          strand.vertices.map((vertex) => apply(before.toCanvas(before.tile(id)), vertex)),
        ),
        placeStrands(now.def.shape, now.tile.ownStrands).map((strand) =>
          strand.vertices.map((vertex) => apply(index.toCanvas(now), vertex)),
        ),
      ];
      old.forEach((line, s) => {
        expect(own[s]).toHaveLength(line.length);
        line.forEach((vertex, v) => {
          expect(distance(defined(own[s]?.[v], 'vertex'), vertex)).toBeLessThan(MOVED[name] ?? 0.005);
        });
      });
    }
  });
});

test('commands still write down a group as measured, in the same places and with the same joins', () => {
  // It has joins of both kinds.
  const design = openExact('gallery/rampart');
  const group = groupAt(design, 0);
  const copied = mustRun(design, { kind: 'copyGroup', group }, idSource('new'));
  expect(copied.groups.map(({ kind }) => kind)).toEqual(['exact', 'measured']);
  expect(joinList(copied, groupAt(copied, 1))).toEqual(joinList(design, group));
  const [before, after] = [indexDesign(design).tiles(group), indexDesign(copied).tiles(groupAt(copied, 1))];
  expect(after.map(({ toGroup }) => toGroup)).toEqual(before.map(({ toGroup }) => toGroup));
});

test('all but 5 of 104 groups are exact', () => {
  const kinds = DESIGNS.flatMap((name) => openExact(name).groups.map(({ kind }) => kind));
  expect(kinds).toHaveLength(104);
  expect(kinds.filter((kind) => kind === 'exact')).toHaveLength(99);
});

test('few numbers are enough for a place', () => {
  const degrees = DESIGNS.flatMap((name) =>
    openExact(name).groups.flatMap((group) =>
      group.kind === 'exact' ? [ringOf(group.ring.order).degree] : [],
    ),
  );
  expect([Math.min(...degrees), Math.max(...degrees)]).toEqual([2, 12]);
});
