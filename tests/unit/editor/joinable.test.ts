import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { defined, edgeIndex } from '../../../src/core/brand.ts';
import type { Command } from '../../../src/core/commands/command.ts';
import { sameEdge } from '../../../src/core/commands/edges.ts';
import { execute } from '../../../src/core/commands/execute.ts';
import { distanceToSegment, placeLine } from '../../../src/core/geometry/segment.ts';
import { compose, rotation, translation } from '../../../src/core/geometry/space.ts';
import { midpoint } from '../../../src/core/geometry/vector.ts';
import { type Design, type EdgeRef, EMPTY_DESIGN } from '../../../src/core/model/design.ts';
import { allTiles, edgeInGroup, indexDesign } from '../../../src/core/model/designIndex.ts';
import { shapeEdges } from '../../../src/core/model/shape.ts';
import {
  isKeptApartByCrop,
  joinableEdges,
  joinCommand,
  nearestEdge,
  type PickedEdge,
} from '../../../src/editor/canvas/joinable.ts';
import { mustRun } from '../../support/commands.ts';
import { idSource, openExact } from '../../support/compare.ts';
import { largeStrata } from '../../support/largeDesign.ts';
import { choice, commandFrom, EXACT_TILES, RECTANGLE } from '../../support/randomCommands.ts';

const edgesOf = (design: Design): readonly EdgeRef[] =>
  allTiles(indexDesign(design)).flatMap(({ id, def }) =>
    shapeEdges(def.shape).map((_, i, { length }) => ({ tile: id, edge: edgeIndex(i, length) })),
  );
const found = (design: Design, picked: PickedEdge, linking: boolean): readonly EdgeRef[] =>
  joinableEdges(indexDesign(design), picked, linking).flatMap(({ edges }) => edges.map(({ ref }) => ref));

describe('the edges that one can be joined to', () => {
  test('are those that a join isn’t refused for, in any design', async () => {
    const palette = [...EXACT_TILES, RECTANGLE];
    await fc.assert(
      fc.property(fc.array(choice, { maxLength: 10 }), fc.nat(), fc.boolean(), (choices, n, linking) => {
        const newId = idSource('new');
        const design = choices.reduce<Design>(
          (before, made) => {
            const result = execute(before, commandFrom(before, made), newId);
            return result.ok ? result.value : before;
          },
          { ...EMPTY_DESIGN, palette },
        );
        const edges = edgesOf(design);
        const def = defined(design.palette[n % design.palette.length], 'tile').id;
        for (const picked of [edges[n % Math.max(1, edges.length)], { def, edge: edgeIndex(n, 3) }]) {
          if (!picked) continue;
          const accepted = edges.filter(
            (fixed) => execute(design, joinCommand(fixed, picked, linking), newId).ok,
          );
          expect(found(design, picked, linking)).toEqual(accepted);
        }
      }),
      { seed: 20150729, numRuns: 60 },
    );
  });

  test('can be kept apart by nothing but a crop and links', () => {
    const newId = idSource('new');
    const square = defined(EXACT_TILES[1], 'square');
    const place = (x: number, def = square.id): Command => ({
      kind: 'placeTile',
      def,
      at: translation(x, 0),
    });
    const run = (design: Design, ...commands: readonly Command[]) =>
      commands.reduce((now, command) => mustRun(now, command, newId), design);
    const placed = run({ ...EMPTY_DESIGN, palette: [square, RECTANGLE] }, place(0), place(200), place(400));
    const edgeOf = (design: Design, g: number, edge = 0): EdgeRef => ({
      tile: defined(design.groups[g]?.tiles[0], 'tile').id,
      edge: edgeIndex(edge, 4),
    });
    const corners = [
      { x: -90, y: -90 },
      { x: -90, y: 90 },
      { x: 90, y: 0 },
    ];
    const [cropped, linked] = [0, 1];
    const design = run(
      placed,
      { kind: 'setCrop', group: defined(placed.groups[cropped], 'group').id, crop: { corners, isOn: true } },
      { kind: 'linkEdges', link: { a: edgeOf(placed, linked), b: edgeOf(placed, 2) } },
    );
    const isKept = (now: Design, picked: PickedEdge, linking: boolean) =>
      isKeptApartByCrop(indexDesign(now), picked, linking);
    for (const linking of [false, true]) {
      expect(isKept(design, edgeOf(design, cropped), linking)).toBe(true);
      // The linked ones can still be joined to each other.
      expect(isKept(design, edgeOf(design, linked, 1), linking)).toBe(false);
    }
    // One that fits is enough, and other lengths have nothing to do with crops.
    const more = run(design, place(600), place(800, RECTANGLE.id));
    expect(isKept(more, edgeOf(more, cropped), false)).toBe(false);
    expect(isKept(more, edgeOf(more, 4), false)).toBe(false);
  });

  test('are found again after a change', () => {
    const newId = idSource('new');
    const [square] = [defined(EXACT_TILES[1], 'square')];
    const place = (x: number): Command => ({ kind: 'placeTile', def: square.id, at: translation(x, 0) });
    const one = mustRun({ ...EMPTY_DESIGN, palette: [square] }, place(0), newId);
    const picked = { def: square.id, edge: edgeIndex(0, 4) };
    expect(found(one, picked, false)).toHaveLength(4);
    expect(found(mustRun(one, place(100), newId), picked, false)).toHaveLength(8);
  });

  test('are found in a few milliseconds among 1,160 tiles', () => {
    const design = largeStrata();
    const index = indexDesign(design);
    const [free] = joinableEdges(
      index,
      { def: defined(design.palette[0], 'tile').id, edge: edgeIndex(0, 3) },
      false,
    );
    expect(free?.edges.length).toBeGreaterThan(50);
    const picked = defined(free?.edges[0], 'edge').ref;
    const start = performance.now();
    joinableEdges(index, picked, true);
    expect(performance.now() - start).toBeLessThan(100);
  });
});

describe('the nearest edge', () => {
  const opened = openExact('old/labyrinth_two_groups');
  const design: Design = {
    ...opened,
    groups: opened.groups.map((group, i) => ({
      ...group,
      toCanvas: compose(rotation<'canvas'>(0.4 * (i + 1)), group.toCanvas),
    })),
  };
  const index = indexDesign(design);
  const [first] = design.palette;
  const joinable = joinableEdges(index, { def: defined(first, 'tile').id, edge: edgeIndex(0, 3) }, false);
  const lines = joinable.flatMap(({ group, edges }) =>
    edges.map(({ ref }) => ({ ref, line: placeLine(group.toCanvas, edgeInGroup(index, ref)) })),
  );

  test('is found wherever the groups are and however they are turned', () => {
    expect(joinable.length).toBeGreaterThan(1);
    for (const { ref, line } of lines) {
      const at = midpoint(line);
      const nearest = defined(nearestEdge(joinable, at, 5), 'edge');
      // Two groups can lie on each other.
      const { line: other } = defined(
        lines.find((each) => sameEdge(each.ref, nearest)),
        'line',
      );
      expect(sameEdge(nearest, ref) || distanceToSegment(at, other) < 1e-6).toBe(true);
    }
  });

  test('is none if all are out of reach', () => {
    const { line } = defined(lines[0], 'edge');
    const { x, y } = midpoint(line);
    expect(nearestEdge(joinable, { x: x + 1e5, y }, 14)).toBeNull();
    expect(nearestEdge([], { x, y }, 14)).toBeNull();
  });
});
