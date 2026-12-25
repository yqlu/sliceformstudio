import { expect, test } from 'vitest';
import { radians, tileDefId } from '../../../src/core/brand.ts';
import { apply, type Point } from '../../../src/core/geometry/space.ts';
import { shapeVertices } from '../../../src/core/model/shape.ts';
import type { TileDef } from '../../../src/core/model/tile.ts';
import { drawingFrame, keptInView } from '../../../src/editor/motif/drawingFrame.ts';

const size = { width: 350, height: 280 };
const tile = (sides: number, turn = 0): TileDef => ({
  id: tileDefId('tile'),
  shape: { kind: 'regular', sides },
  motif: { kind: 'none' },
  turn: radians(turn),
});
const inDrawing = (def: TileDef, points: readonly Point<'tile'>[] = [], room = size) => {
  const frame = drawingFrame(def, points, room);
  const at = (point: Point<'tile'>) => apply(frame, point);
  return { corners: shapeVertices(def.shape).map(at), points: points.map(at) };
};
const reach = (places: readonly Point<'screen'>[]) => ({
  x: Math.max(...places.map(({ x }) => Math.abs(x))),
  y: Math.max(...places.map(({ y }) => Math.abs(y))),
});

test('a tile fills the drawing, however it is turned, and has room around it', () => {
  for (const [sides, turn] of [
    [3, 0],
    [4, 0.3],
    [12, 1],
    [18, 0],
  ] as const) {
    const { y } = reach(inDrawing(tile(sides, turn)).corners);
    expect(y).toBeGreaterThan(70);
    expect(y).toBeLessThan(140 - 20);
  }
});

test('a control point beside the tile changes nothing as long as it can be seen', () => {
  const def = tile(12);
  const [alone, beside] = [inDrawing(def), inDrawing(def, [{ x: 130, y: 0 }])];
  expect(beside.corners).toEqual(alone.corners);
});

test('one that is far out makes the drawing smaller', () => {
  const { corners, points } = inDrawing(tile(12), [{ x: 900, y: -40 }]);
  expect(reach(points).x).toBeLessThanOrEqual(175 - 10 + 0.01);
  expect(reach(corners).y).toBeLessThan(60);
});

test('a drawing without any room is still one', () => {
  for (const { x, y } of inDrawing(tile(5), [], { width: 0, height: 0 }).corners) {
    expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true);
  }
});

test('what is dragged stays in view, and doesn’t make the drawing smaller', () => {
  expect(keptInView({ x: 10, y: -20 }, size)).toEqual({ x: 10, y: -20 });
  expect(keptInView({ x: 900, y: -900 }, size)).toEqual({ x: 165, y: -130 });
});
