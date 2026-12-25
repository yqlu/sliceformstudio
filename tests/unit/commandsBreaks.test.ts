import { describe, expect, test } from 'vitest';
import { defined, type TileId } from '../../src/core/brand.ts';
import { joinsBrokenAt } from '../../src/core/commands/breakEdge.ts';
import type { Design } from '../../src/core/model/design.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import { settleColors } from '../../src/core/trace/settleColors.ts';
import { edgeAt, groupAt, joinList, mustRun, tileAt } from '../support/commands.ts';
import { expectPoint, idSource, openCorpus, openExact } from '../support/compare.ts';
import { recordedScenario, type XY } from '../support/recordings.ts';

interface RecordedBreak {
  /** [tile, edge] in the only group. */
  readonly clicked: XY;
  readonly partner: XY;
  readonly removed: readonly (readonly [XY, XY])[];
  readonly stays: readonly number[];
  readonly leaves: readonly number[];
  readonly moved: { readonly stays: XY; readonly leaves: XY };
}
const { sweep } = recordedScenario<{
  sweep: { designs: Readonly<Record<string, readonly RecordedBreak[]>> };
}>('breaks');

describe.each([
  { positions: 'measured', open: (name: string) => openCorpus(name).design, tolerance: 1e-5 },
  // Exact edges point in slightly other directions than the rounded ones in the file.
  { positions: 'exact', open: openExact, tolerance: 1e-4 },
])(
  'every joined edge, clicked from both sides, with $positions positions',
  ({ positions, open, tolerance }) => {
    test.each(Object.entries(sweep.designs))('%s', (name, breaks) => {
      const design = open(name);
      const group = groupAt(design, 0);
      const before = indexDesign(design).tiles(group);
      const place = new Map<TileId, number>(before.map((tile) => [tile.id, tile.position]));
      expect(breaks).toHaveLength(joinList(design, group).length * 2);

      for (const recorded of breaks) {
        const where = `edge ${recorded.clicked}`;
        const edge = edgeAt(design, [0, ...recorded.clicked]);
        const broken = mustRun(design, { kind: 'breakEdge', edge }, idSource('new'));
        expect(broken.groups.map(({ kind }) => kind)).toEqual([positions, positions]);
        const index = indexDesign(broken);
        const parts = broken.groups.map(({ id }) => index.tiles(id));
        expect(
          parts.map((tiles) => tiles.map((tile) => place.get(tile.id))),
          where,
        ).toEqual([recorded.stays, recorded.leaves]);

        // Joins as they were called before the break.
        const kept = broken.groups.flatMap(({ id }) =>
          index.joins(id).map(({ a, b, planar }) => {
            const ends = [a, b].map((end): XY => [defined(place.get(end.tile), 'tile'), end.edge]);
            ends.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
            return JSON.stringify([...ends, planar]);
          }),
        );
        const removed = recorded.removed.map((join) => JSON.stringify([...join, true]));
        expect([...kept, ...removed].sort(), where).toEqual(joinList(design, group));
        const announced = joinsBrokenAt(indexDesign(design), edge).map(({ a, b, planar }) => {
          const ends = [a, b].map((end): XY => [defined(place.get(end.tile), 'tile'), end.edge]);
          return JSON.stringify([...ends.sort((p, q) => p[0] - q[0] || p[1] - q[1]), planar]);
        });
        expect(announced.sort(), where).toEqual(removed.sort());

        [recorded.moved.stays, recorded.moved.leaves].forEach((moved, g) => {
          for (const tile of defined(parts[g], 'group')) {
            const from = indexDesign(design).toCanvas(indexDesign(design).tile(tile.id));
            const to = index.toCanvas(tile);
            expectPoint({ x: to.e - from.e, y: to.f - from.f }, moved, tolerance, `${where} shift`);
            expect([to.a, to.b, to.c, to.d], where).toEqual([from.a, from.b, from.c, from.d]);
          }
        });
      }
    });
  },
);

test('an edge that is not joined cannot be broken', () => {
  const { design } = openCorpus('starter/squares');
  const index = indexDesign(design);
  const free = [0, 1, 2, 3].map((e) => edgeAt(design, [0, 0, e])).find((edge) => !index.partner(edge));
  const command = { kind: 'breakEdge', edge: defined(free, 'free edge') } as const;
  expect(() => mustRun(design, command, idSource('new'))).toThrow('notJoined');
  expect(joinsBrokenAt(index, command.edge)).toEqual([]);
});

test('tiles keep their ids, so crop points and colors stay on them', () => {
  const design = settleColors(openCorpus('gallery/foliage_colored').design);
  const index = indexDesign(design);
  const { a } = defined(index.joins(groupAt(design, 0))[0], 'join');
  const broken = mustRun(design, { kind: 'breakEdge', edge: a }, idSource('new'));
  expect(broken.crop).toEqual(design.crop);
  // The crop can cut strands in other places now, and pieces of a strip are listed one by one.
  const strandsOf = ({ colors }: Design) =>
    colors.map(({ color, strips }) => [
      color,
      new Set(strips.flat().map(({ tile, strand }) => `${tile}/${strand}`)),
    ]);
  expect(strandsOf(broken)).toEqual(strandsOf(design));
  expect(broken.groups).toHaveLength(2);
  expect(tileAt(broken, 0, 0).group.id).toBe(groupAt(design, 0));
});
