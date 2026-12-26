import { describe, expect, test } from 'vitest';
import { edgeIndex } from '../../src/core/brand.ts';
import { isDrawn, type TileShape } from '../../src/core/model/tile.ts';
import { strandsInside } from '../../src/core/pattern/inside.ts';
import { placeStrands } from '../../src/core/pattern/place.ts';
import { openCorpus } from '../support/compare.ts';
import { generateStrands } from '../support/drawn.ts';
import { DESIGNS, type XY } from '../support/recordings.ts';

/** A square of 100 px without its bottom right quarter. Edges: top, right, bottom of the notch, its side, ... */
const L_SHAPE: TileShape = {
  kind: 'measured',
  vertices: [
    { x: -50, y: -50 },
    { x: 50, y: -50 },
    { x: 50, y: 0 },
    { x: 0, y: 0 },
    { x: 0, y: 50 },
    { x: -50, y: 50 },
  ],
};
const [TOP, RIGHT, UNDER, SIDE, BOTTOM] = [0, 1, 2, 3, 4];

/** A strand between two edges, by how far along each it is. */
const isInside = (
  [from, start]: XY,
  [to, end]: XY,
  corners: readonly XY[] = [],
  shape: TileShape = L_SHAPE,
) =>
  strandsInside(
    shape,
    placeStrands(shape, [
      {
        start: { edge: edgeIndex(from, 6), proportion: 1 - start },
        end: { edge: edgeIndex(to, 6), proportion: 1 - end },
        path: { kind: 'absolute', points: corners.map(([x, y]) => ({ x, y })) },
      },
    ]),
  );

describe('a strand on a concave tile', () => {
  test('is outside if it cuts across the notch, although it has no corner there', () => {
    expect(isInside([UNDER, 0.5], [SIDE, 0.5])).toBe(false);
    expect(isInside([RIGHT, 0.5], [BOTTOM, 0.5])).toBe(false);
    expect(isInside([RIGHT, 0.5], [BOTTOM, 0.5], [[-25, -25]])).toBe(true);
  });

  test('is outside if a corner is', () => {
    expect(isInside([TOP, 0.5], [RIGHT, 0.5], [[0, -51]])).toBe(false);
    expect(isInside([TOP, 0.5], [RIGHT, 0.5], [[10, 10]])).toBe(false);
    expect(isInside([TOP, 0.5], [RIGHT, 0.5], [[1e17, 0]])).toBe(false);
    expect(isInside([TOP, 0.5], [RIGHT, 0.5], [[Number.NaN, 0]])).toBe(false);
  });

  test('may touch the border or run along it, whatever rounding makes of it', () => {
    for (const nudge of [-1e-5, 0, 1e-5]) {
      expect(isInside([TOP, 0.5], [SIDE, 0.5], [[0, nudge]]), 'through the inner corner').toBe(true);
      expect(isInside([RIGHT, 1], [BOTTOM, 0], [[nudge, nudge]]), 'along the notch').toBe(true);
      expect(isInside([RIGHT, 0.5], [BOTTOM, 0.5], [[-50 + nudge, -20]]), 'a corner on an edge').toBe(true);
    }
    expect(isInside([TOP, 0.2], [TOP, 0.8]), 'along its own edge').toBe(true);
  });

  test('is outside even if it only just leaves', () => {
    expect(isInside([TOP, 0.5], [SIDE, 0.5], [[0.1, 0.1]])).toBe(false);
  });
});

test('a straight strand never leaves a convex tile, however close to a corner it starts', () => {
  const square: TileShape = { kind: 'regular', sides: 4 };
  for (let start = 0; start <= 1; start += 0.001) {
    for (const [edge, end] of [
      [1, 0.5],
      [2, 0.5],
      [2, 0],
    ] as const) {
      expect(isInside([0, start], [edge, end], [], square), `${start} to edge ${edge}`).toBe(true);
    }
  }
});

test('the motifs of all bundled designs are inside their tiles', () => {
  for (const name of DESIGNS) {
    for (const [i, def] of openCorpus(name).design.palette.filter(isDrawn).entries()) {
      expect(strandsInside(def.shape, generateStrands(def)), `${name} tile ${i}`).toBe(true);
    }
  }
});
