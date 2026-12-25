import { readdirSync } from 'node:fs';
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { defined, edgeIndex, tileDefId } from '../../../src/core/brand.ts';
import type { Command } from '../../../src/core/commands/command.ts';
import { contains } from '../../../src/core/geometry/polygon.ts';
import { apply, compose, type Point, rotation, translation } from '../../../src/core/geometry/space.ts';
import { distance, midpoint } from '../../../src/core/geometry/vector.ts';
import { type Design, EMPTY_DESIGN } from '../../../src/core/model/design.ts';
import { shapeEdges, shapeVertices } from '../../../src/core/model/shape.ts';
import type { TileDef } from '../../../src/core/model/tile.ts';
import { boundsOf, sceneOf } from '../../../src/editor/canvas/scene.ts';
import { edgeAt, reachAt, targetAt } from '../../../src/editor/canvas/targets.ts';
import { mustRun } from '../../support/commands.ts';
import { idSource, openExact } from '../../support/compare.ts';
import { largeStrata } from '../../support/largeDesign.ts';

const tile = (sides: number): TileDef => ({
  id: tileDefId(`${sides} sides`),
  shape: { kind: 'regular', sides },
  motif: { kind: 'none' },
});
const SQUARE = tile(4);
const build = (...commands: readonly Command[]): Design => {
  const newId = idSource('new');
  const empty: Design = { ...EMPTY_DESIGN, palette: [SQUARE, tile(3), tile(12)] };
  return commands.reduce((design, command) => mustRun(design, command, newId), empty);
};
const place = (x: number, y = 0, def = SQUARE): Command => ({
  kind: 'placeTile',
  def: def.id,
  at: translation(x, y),
});
/** At 1:1, with a mouse. */
const REACH = reachAt(1, 'fine');
const at = (x: number, y: number): Point<'canvas'> => ({ x, y });
const tileIn = (design: Design, group: number) => defined(design.groups[group]?.tiles[0], 'tile').id;

describe('what is under the pointer', () => {
  // From -25 to 25 each way.
  const one = build(place(0));
  const scene = sceneOf(one);
  const id = tileIn(one, 0);

  test('the middle of a tile is the tile', () => {
    expect(targetAt(scene, at(0, 0), REACH)).toEqual({ kind: 'tile', tile: id });
    expect(targetAt(scene, at(14, 0), REACH)).toEqual({ kind: 'tile', tile: id });
  });

  test('close to an edge it is the edge, on either side', () => {
    const { edges, middles } = edgesOnCanvas(one, 0);
    for (const [i, middle] of middles.entries()) {
      // 9 px away from it, which is far more than the line is wide.
      for (const k of [0.64, 0.85, 1, 1.2, 1.36]) {
        expect(targetAt(scene, at(middle.x * k, middle.y * k), REACH)).toEqual({
          kind: 'edge',
          edge: { tile: id, edge: edgeIndex(i, edges.length) },
        });
      }
    }
  });

  test('close to a corner it is the vertex', () => {
    const corners = shapeVertices(SQUARE.shape);
    for (const [vertex, { x, y }] of corners.entries()) {
      for (const k of [0.8, 1, 1.2]) {
        expect(targetAt(scene, at(x * k, y * k), REACH)).toEqual({ kind: 'vertex', tile: id, vertex });
      }
    }
  });

  test('further away there is nothing', () => {
    expect(targetAt(scene, at(37, 0), REACH)).toBeNull();
    expect(targetAt(scene, at(33, 33), REACH)).toBeNull();
    expect(targetAt(sceneOf(EMPTY_DESIGN), at(0, 0), REACH)).toBeNull();
  });

  test('a finger reaches further than a mouse', () => {
    expect(targetAt(scene, at(38, 0), reachAt(1, 'coarse'))?.kind).toBe('edge');
  });

  test('the reach is the same on the screen at every zoom', () => {
    expect(targetAt(scene, at(33, 0), reachAt(0.5, 'fine'))?.kind).toBe('edge');
    expect(targetAt(scene, at(33, 0), reachAt(2, 'fine'))).toBeNull();
    expect(targetAt(scene, at(18, 0), reachAt(2, 'fine'))?.kind).toBe('tile');
  });

  test('most of an edge is the edge and not one of its corners, at every zoom', () => {
    for (const zoom of [2, 1, 0.5, 0.2]) {
      for (const precision of ['fine', 'coarse'] as const) {
        const kinds = Array.from({ length: 100 }, (_, i) => {
          return targetAt(scene, at(25, i / 2 - 24.75), reachAt(zoom, precision))?.kind;
        });
        expect(kinds.filter((kind) => kind === 'edge').length).toBeGreaterThanOrEqual(60);
        expect(new Set(kinds)).toEqual(new Set(['vertex', 'edge']));
      }
    }
  });

  test('a corner leaves enough of an edge to hit, however small it is on the screen', () => {
    for (const zoom of [1, 0.3, 0.1]) {
      for (const precision of ['fine', 'coarse'] as const) {
        expect(targetAt(scene, at(26, 5), reachAt(zoom, precision))?.kind).toBe('edge');
        expect(targetAt(scene, at(26, 24), reachAt(zoom, precision))?.kind).toBe('vertex');
      }
    }
  });

  test('a finger can hit all three from within a tile', () => {
    const reach = reachAt(1, 'coarse');
    expect(targetAt(scene, at(12, 0), reach)?.kind).toBe('tile');
    expect(targetAt(scene, at(17, 0), reach)?.kind).toBe('edge');
    expect(targetAt(scene, at(18, 18), reach)?.kind).toBe('vertex');
  });

  test('the middle of a tile can be hit however small it is on the screen', () => {
    const triangle = build(place(0, 0, tile(3)));
    for (const zoom of [1, 0.2, 0.05]) {
      for (const pointer of ['fine', 'coarse'] as const) {
        expect(targetAt(sceneOf(triangle), at(0, 0), reachAt(zoom, pointer))?.kind).toBe('tile');
      }
    }
  });
});

test('the middle of every tile of the starters is the tile, at every zoom', () => {
  for (const file of readdirSync('tests/corpus/starter')) {
    const name = file.replace('.slfm', '');
    const scene = sceneOf(openExact(`starter/${name}`));
    for (const { placed, middle } of scene.tiles) {
      if (!contains(shapeVertices(placed.def.shape), { x: 0, y: 0 })) continue;
      for (const zoom of [4, 1, 0.5, 0.1]) {
        for (const pointer of ['fine', 'coarse'] as const) {
          const target = targetAt(scene, middle, reachAt(zoom, pointer));
          expect(target, `${name}, ${pointer}, zoom ${zoom}`).toEqual({ kind: 'tile', tile: placed.id });
        }
      }
    }
  }
});

describe('the edge of a single tile', () => {
  const [square, reach] = [SQUARE.shape, reachAt(2, 'fine')];
  test('is the one that the point is on, from both sides', () => {
    for (const [i, line] of shapeEdges(square).entries()) {
      const { x, y } = midpoint(line);
      for (const k of [0.9, 1, 1.1]) expect(edgeAt(square, { x: x * k, y: y * k }, reach)).toBe(i);
    }
  });
  test('is none in the middle or further away', () => {
    expect(edgeAt(square, { x: 0, y: 0 }, reach)).toBeNull();
    expect(edgeAt(square, { x: 40, y: 0 }, reach)).toBeNull();
    expect(edgeAt(square, { x: 0, y: 0 }, reachAt(0.01, 'coarse'))).toBeNull();
  });
});

describe('tiles on top of each other', () => {
  const design = build(place(0), place(20, 20));
  const scene = sceneOf(design);
  const [below, above] = [tileIn(design, 0), tileIn(design, 1)];

  test('the one that is painted last is hit', () => {
    expect(targetAt(scene, at(10, 10), REACH)).toEqual({ kind: 'tile', tile: above });
    expect(targetAt(scene, at(-15, -15), REACH)).toEqual({ kind: 'tile', tile: below });
  });

  test('a covered edge or vertex can’t be hit', () => {
    // On the right edge of the lower tile, and on its corner.
    expect(targetAt(scene, at(25, 10), REACH)).toEqual({ kind: 'tile', tile: above });
    expect(targetAt(scene, at(25, 25), REACH)).toEqual({ kind: 'tile', tile: above });
  });

  test('an edge of the upper tile can be hit from the lower one', () => {
    expect(targetAt(scene, at(-8, 18), REACH)).toMatchObject({ kind: 'edge', edge: { tile: above } });
  });
});

test('of two joined edges, the one of the tile under the pointer is not hidden by its neighbour', () => {
  const newId = idSource('new');
  const apart = build(place(0), place(200));
  const [fixed, moving] = [0, 1].map((group) => ({ tile: tileIn(apart, group), edge: edgeIndex(0, 4) }));
  const design = mustRun(
    apart,
    { kind: 'joinEdges', fixed: defined(fixed, 'edge'), moving: defined(moving, 'edge'), planar: true },
    newId,
  );
  const { y } = defined(edgesOnCanvas(design, 0).middles[0], 'edge');
  for (const beside of [-2, 2]) {
    expect(targetAt(sceneOf(design), at(0, y + beside), REACH)?.kind).toBe('edge');
  }
});

test('matches a search through all corners and edges, in a design with turned groups', async () => {
  const opened = openExact('starter/girih');
  const design: Design = {
    ...opened,
    groups: opened.groups.map((group, i) => ({
      ...group,
      toCanvas: compose(rotation<'canvas'>(0.3 * (i + 1)), group.toCanvas),
    })),
  };
  const scene = sceneOf(design);
  const box = defined(boundsOf(scene), 'bounds');
  const place = fc.record({
    x: fc.double({ min: box.left - 30, max: box.right + 30, noNaN: true }),
    y: fc.double({ min: box.top - 30, max: box.bottom + 30, noNaN: true }),
  });
  await fc.assert(
    fc.property(place, (point) => {
      const target = targetAt(scene, point, REACH);
      const corners = scene.tiles.flatMap(({ placed, toCanvas }) =>
        shapeVertices(placed.def.shape).map((corner) => distance(apply(toCanvas, corner), point)),
      );
      const isNearCorner = Math.min(...corners) < REACH.vertex;
      expect(target?.kind === 'vertex').toBe(isNearCorner);
    }),
    { seed: 20150729, numRuns: 500 },
  );
});

describe('the scene', () => {
  test('stays the same while only the view changes', () => {
    const design = build(place(0));
    const scene = sceneOf(design);
    expect(sceneOf({ ...design, view: translation(5, 5) })).toBe(scene);
    const more = mustRun(design, place(100), idSource('more'));
    expect(sceneOf(more).tiles).toHaveLength(2);
  });

  test('stays the same while another one is shown, as with a motif that isn’t applied yet', () => {
    const [design, shown] = [build(place(0)), build(place(100))];
    const scenes = [sceneOf(design), sceneOf(shown)];
    expect(sceneOf(design)).toBe(scenes[0]);
    expect(sceneOf(shown)).toBe(scenes[1]);
    expect(sceneOf(shown)).toBe(scenes[1]);
    expect(sceneOf(design)).toBe(scenes[0]);
  });

  test('its bounds are those of all corners, wherever the groups are', () => {
    expect(boundsOf(sceneOf(EMPTY_DESIGN))).toBeNull();
    const box = defined(boundsOf(sceneOf(build(place(0), place(300, -100)))), 'bounds');
    expect(box.left).toBeCloseTo(-25);
    expect(box.right).toBeCloseTo(325);
    expect(box.top).toBeCloseTo(-125);
    expect(box.bottom).toBeCloseTo(25);
  });

  test('pointing at 1,160 tiles takes far less than a frame', () => {
    const scene = sceneOf(largeStrata());
    const box = defined(boundsOf(scene), 'bounds');
    const start = performance.now();
    for (let i = 0; i < 1000; i++) {
      const part = i / 1000;
      const point = at(
        box.left + (box.right - box.left) * part,
        box.top + ((box.bottom - box.top) * ((i * 7) % 11)) / 11,
      );
      targetAt(scene, point, REACH);
    }
    expect((performance.now() - start) / 1000).toBeLessThan(2);
  });
});

function edgesOnCanvas(design: Design, group: number) {
  const { placed, toCanvas } = defined(
    sceneOf(design).tiles.find((other) => other.placed.group === design.groups[group]),
    'tile',
  );
  const edges = shapeEdges(placed.def.shape);
  return { edges, middles: edges.map((edge) => apply(toCanvas, midpoint(edge))) };
}
