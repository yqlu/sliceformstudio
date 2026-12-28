import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { groupId, stripIndex } from '../../src/core/brand.ts';
import type { Design } from '../../src/core/model/design.ts';
import { PaperModel, ROWS, STEP } from '../../src/core/paper/paperModel.ts';
import { type Node, type PaperStrip, paperOf } from '../../src/core/paper/paperStrips.ts';
import { slitFor } from '../../src/core/paper/shape.ts';
import { traceDesign } from '../../src/core/trace/traceDesign.ts';
import { openExact } from '../support/compare.ts';
import { randomDesign } from '../support/randomDesign.ts';

const THICKNESS = 0.42;
const paperIn = (design: Design) => paperOf(design, traceDesign(design));
const modelOf = (strips: readonly PaperStrip[], extension = 0) =>
  new PaperModel(strips, THICKNESS, extension);

/** Along x and y, with slits where it says over or under. */
type Corner = readonly [x: number, y: number, crosses?: 'over' | 'under'];
const strip = (corners: readonly Corner[], closed = false): PaperStrip => ({
  closed,
  tips: { start: !closed, end: !closed },
  ref: { group: groupId('a'), strip: stripIndex(0) },
  nodes: corners.map(
    ([x, y, crosses]): Node => ({
      x,
      y,
      jumps: false,
      cut: crosses ? { over: crosses === 'over', across: [{ x: 0.6, y: 0.8 }] } : null,
    }),
  ),
});

type Vector = readonly [number, number, number];
/** The triangles of a mesh: how large each is, which way it looks, and where its middle is. */
function trianglesOf({ mesh }: PaperModel) {
  const cornerAt = (i: number): Vector => {
    const v = 3 * (mesh.indices[i] ?? Number.NaN);
    const [x = Number.NaN, y = Number.NaN, z = Number.NaN] = mesh.positions.subarray(v, v + 3);
    return [x, y, z];
  };
  const minus = (a: Vector, b: Vector): Vector => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  return Array.from({ length: mesh.indices.length / 3 }, (_, i) => {
    const [a, b, c] = [cornerAt(3 * i), cornerAt(3 * i + 1), cornerAt(3 * i + 2)];
    const [u, v] = [minus(b, a), minus(c, a)];
    const normal: Vector = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const area = Math.hypot(...normal) / 2;
    const middle = [0, 1, 2].map((k) => ((a[k] ?? 0) + (b[k] ?? 0) + (c[k] ?? 0)) / 3);
    return { area, normal, middle: { x: middle[0] ?? 0, y: middle[1] ?? 0, z: middle[2] ?? 0 } };
  });
}
const sum = (all: readonly { readonly area: number }[]) => all.reduce((total, { area }) => total + area, 0);

describe('a strip that lies along x', () => {
  // Heights go from 0 to 1. On the canvas y goes down, and here up.
  const straight = strip([
    [0, 5],
    [40, 5, 'over'],
    [90, 5, 'under'],
    [140, 5],
  ]);
  const slit = slitFor([straight], THICKNESS);
  const triangles = trianglesOf(modelOf([straight]));
  const wall = triangles.filter(({ normal }) => Math.abs(normal[1]) > 1e-6);

  test('has two sides that look away from each other, without what the slits take out', () => {
    for (const side of [1, -1]) {
      const own = wall.filter(({ normal }) => Math.sign(normal[1]) === side);
      expect(sum(own)).toBeCloseTo(140 - 2 * (slit / 2), 3);
      for (const { middle } of own) expect(middle.y).toBeCloseTo(-5 + (side * THICKNESS) / 2, 4);
    }
  });

  test('is cut from below where it goes over, and from above where it goes under', () => {
    const partsAt = (x: number, near = slit / 2) =>
      new Set(wall.filter(({ middle }) => Math.abs(middle.x - x) < near).map(({ middle }) => middle.z > 0.5));
    expect(partsAt(40)).toEqual(new Set([true]));
    expect(partsAt(90)).toEqual(new Set([false]));
    expect(partsAt(65, STEP)).toEqual(new Set([true, false]));
  });

  test('has cut edges all around, so that nobody can look into it', () => {
    const edges = triangles.filter((triangle) => !wall.includes(triangle));
    const [flat, upright] = [0, 1].map((k) =>
      edges.filter(({ normal }) => (k === 0 ? Math.abs(normal[2]) > 1e-6 : Math.abs(normal[0]) > 1e-6)),
    );
    // Above and below, also where a slit ends in the middle. Then both ends, and two sides of each slit.
    expect(sum(flat ?? [])).toBeCloseTo(2 * 140 * THICKNESS, 3);
    expect(sum(upright ?? [])).toBeCloseTo((2 + 2) * THICKNESS, 3);
  });

  test('says where its ends reach beyond the last crossing', () => {
    const { mesh } = modelOf([straight], 15);
    for (let v = 0; v < mesh.along.length; v++) {
      const along = mesh.along[v] ?? Number.NaN;
      const tip = along < 15 ? along - 15 : along > 125 ? along - 125 : 0;
      expect(mesh.tips[2 * v]).toBeCloseTo(tip, 4);
      expect(mesh.tips[2 * v + 1]).toBeCloseTo(0, 6);
    }
  });
});

test('longer ends are the same paper, with its tips stretched', () => {
  // The graphics card does that while someone moves the slider.
  const cut = (tip: number) =>
    strip([
      [-tip, 0],
      [0, 0, 'over'],
      [60, 0, 'under'],
      [60 + tip * 0.6, tip * 0.8],
    ]);
  const [short, long] = [modelOf([cut(10)], 10).mesh, modelOf([cut(16)], 16).mesh];
  const boxOf = (at: (v: number) => readonly [number, number]) => {
    const all = Array.from({ length: short.along.length }, (_, v) => at(v));
    const [xs, ys] = [all.map(([x]) => x), all.map(([, y]) => y)];
    return [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  };
  const stretched = boxOf((v) => {
    const [x = Number.NaN, y = Number.NaN] = short.positions.subarray(3 * v, 3 * v + 2);
    const [tipX = Number.NaN, tipY = Number.NaN] = short.tips.subarray(2 * v, 2 * v + 2);
    return [x + tipX * (16 / 10 - 1), y + tipY * (16 / 10 - 1)];
  });
  const { left, right, bottom } = long.box;
  const [least = 0, most = 0, lowest = 0] = stretched;
  // The box goes by the middle of the paper.
  expect(least).toBeCloseTo(left, 4);
  expect(Math.abs(most - right)).toBeLessThan(THICKNESS);
  expect(Math.abs(lowest - bottom)).toBeLessThan(THICKNESS);
});

test('a bend has no gap and no paper that is thicker', () => {
  const { mesh, columns } = modelOf([
    strip([
      [0, 0],
      [50, 0],
      [50, 60],
    ]),
  ]);
  const [first, second] = columns.panels;
  if (!first || !second) throw new Error('Not bent');
  // The last place of one part is at the same corners as the first one of the next.
  for (const side of [0, 1]) {
    const cornerOf = (station: number) => {
      const v = (station * 2 + side) * ROWS * 3;
      return [...mesh.positions.subarray(v, v + 3)];
    };
    const corner = cornerOf(first.last);
    expect(cornerOf(second.first)).toEqual(corner);
    expect(Math.abs((corner[0] ?? 0) - 50)).toBeCloseTo(THICKNESS / 2, 4);
    expect(Math.abs(corner[1] ?? 0)).toBeCloseTo(THICKNESS / 2, 4);
  }
});

test('a loop has no ends, and is as long as all of its sides', () => {
  const square = strip(
    [
      [0, 0],
      [100, 0],
      [100, 100],
      [0, 100],
    ],
    true,
  );
  const triangles = trianglesOf(modelOf([square]));
  const upright = triangles.filter(({ normal }) => Math.abs(normal[2]) < 1e-9);
  // Outside and inside, which are longer and shorter by the same.
  expect(sum(upright)).toBeCloseTo(2 * 400, 2);
});

test('there is a place for light every few px, and closer to each other at bends and slits', () => {
  const { columns } = modelOf(paperIn(openExact('gallery/festival_colored')));
  for (const { first, last } of columns.panels) {
    for (let i = first; i < last; i++) {
      const apart = (columns.stationAlong[i + 1] ?? Number.NaN) - (columns.stationAlong[i] ?? Number.NaN);
      expect(apart).toBeGreaterThan(0);
      expect(apart).toBeLessThan(1.5 * STEP);
    }
  }
});

test('the mesh of any strips is sound', async () => {
  await fc.assert(
    fc.property(randomDesign, ({ design }) => {
      const strips = paperIn(design);
      const { mesh, columns } = modelOf(strips, design.settings.extension);
      const corners = mesh.positions.length / 3;
      expect(mesh.stripCount).toBe(strips.length);
      expect(corners).toBe(columns.count * ROWS + columns.capColumn.length * 4);
      for (const values of [mesh.positions, mesh.along, mesh.tips, columns.facing, columns.sampleAt])
        expect(values.every(Number.isFinite)).toBe(true);
      expect(mesh.indices.every((corner) => corner < corners)).toBe(true);
      expect(mesh.strip.every((one) => one < strips.length)).toBe(true);
      expect(columns.capColumn.every((column) => column < columns.count)).toBe(true);
    }),
    { numRuns: 200 },
  );
});
