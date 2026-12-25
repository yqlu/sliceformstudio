import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { defined, degrees, edgeIndex, tileDefId } from '../../src/core/brand.ts';
import type { CustomTemplate, Motif, TileShape } from '../../src/core/model/tile.ts';
import { generateStrands } from '../../src/core/pattern/generate.ts';
import { MOTIF_PARAMETERS } from '../../src/core/pattern/parameters.ts';
import { edgeEnds, type Strand, strandLengths } from '../../src/core/pattern/strand.ts';
import { expectLengths } from '../support/compare.ts';

const draw = (shape: TileShape, motif: Motif) => generateStrands({ id: tileDefId('tile'), shape, motif });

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
const regular = fc.integer({ min: 3, max: 18 }).map((sides): TileShape => ({ kind: 'regular', sides }));
const sidesOf = (shape: TileShape) => (shape.kind === 'regular' ? shape.sides : 6);

test('any numbers give strands or none, but never an error', async () => {
  // Files can hold values that no slider allows, and an optimizer run can leave its range.
  const number = fc.oneof(
    fc.double({ min: -400, max: 400 }),
    fc.constantFrom(0, 0.5, 1, 45, 90, 180, -1, 1e9, Number.NaN, Infinity),
  );
  const edge = fc.integer({ min: 0, max: 2 }).map((i) => edgeIndex(i, 3));
  const template: fc.Arbitrary<CustomTemplate> = fc.record({
    edges: fc.oneof(
      fc.record({ kind: fc.constant('every' as const), interval: number, start: number, span: number }),
      fc.record({
        kind: fc.constant('manual' as const),
        pairs: fc.array(fc.record({ start: edge, end: edge, flipped: fc.boolean() }), { maxLength: 4 }),
      }),
    ),
    startOffset: number,
    endOffset: number,
    symmetry: fc.constantFrom('mirrorExtend', 'mirrorTruncate', 'none'),
    controlPoints: fc.array(fc.record({ x: number, y: number }), { maxLength: 6 }),
  });
  const motif: fc.Arbitrary<Motif> = fc.oneof(
    fc.record({
      kind: fc.constantFrom('star', 'rosette', 'extendedRosette'),
      angle: number.map(degrees),
      depth: number,
    }),
    fc.record({ kind: fc.constant('hankin' as const), angle: number.map(degrees), offset: number }),
    fc.record({ kind: fc.constant('custom' as const), templates: fc.array(template, { maxLength: 3 }) }),
  );
  await fc.assert(
    fc.property(fc.oneof(regular, fc.constant(L_SHAPE)), motif, (shape, any) => {
      expect(Array.isArray(draw(shape, any))).toBe(true);
    }),
    { numRuns: 500, seed: 1 },
  );
});

test('strands of a Star or Rosette are the same at every edge and from both ends', async () => {
  // The rosette lengths printed in the 2015 paper (Fig. 3) and the journal paper (Fig. 10) end in [2.5,1.7].
  // That is a misprint for [1.7,2.5]: every one of these strands is its own mirror image.
  const kinds = fc.constantFrom('star', 'rosette', 'extendedRosette');
  await fc.assert(
    fc.property(
      kinds,
      regular,
      fc.double({ min: 0.05, max: 0.95, noNaN: true }),
      fc.nat(),
      (kind, shape, where, extra) => {
        const { angle, depth } = MOTIF_PARAMETERS[kind](sidesOf(shape));
        const strands = draw(shape, {
          kind,
          angle: degrees(angle.min + where * (angle.max - angle.min)),
          depth: depth.min + (extra % Math.max(1, depth.max - depth.min + 1)),
        });
        const [first] = strands;
        if (!first) return; // An Extended Rosette that can't be drawn at this angle.
        // Rays that are almost parallel meet far away, and where those that are almost on one line meet depends
        // on the last digit of the corners, which are rounded.
        fc.pre(first.vertices.every(({ x, y }) => Math.hypot(x, y) < 1000) && turnInTheMiddle(first) > 1);
        const lengths = strandLengths(first);
        expectLengths(lengths.map((segment) => segment.toReversed()).toReversed(), lengths, 1e-3, 'reversed');
        strands.forEach((strand, i) => {
          expectLengths(strandLengths(strand), lengths, 1e-3, `strand ${i}`);
        });
      },
    ),
    { numRuns: 200, seed: 2 },
  );
});

/** Degrees. */
function turnInTheMiddle({ vertices }: Strand): number {
  const middle = Math.floor(vertices.length / 2);
  const [before, at, after] = vertices.slice(middle - 1, middle + 2);
  if (!before || !at || !after) return 0;
  const heading = (from: typeof at, to: typeof at) => Math.atan2(to.y - from.y, to.x - from.x);
  const turn = Math.abs(heading(before, at) - heading(at, after)) * (180 / Math.PI);
  return Math.min(turn, 360 - turn);
}

test('a Hankin motif uses both rays of every edge, or draws nothing', async () => {
  const angle = fc.double({ min: 0, max: 90, noNaN: true });
  const offset = fc.double({ min: -0.4, max: 0.4, noNaN: true });
  await fc.assert(
    fc.property(fc.oneof(regular, fc.constant(L_SHAPE)), angle, offset, (shape, at, by) => {
      const strands = draw(shape, { kind: 'hankin', angle: degrees(at), offset: by });
      if (strands.length === 0) return;
      const sides = sidesOf(shape);
      expect(strands).toHaveLength(sides);
      for (const ends of edgeEnds(strands, sides)) {
        expect(ends).toHaveLength(2);
        const [low, high] = [defined(ends[0], 'end'), defined(ends[1], 'end')];
        expect(low.proportion).toBeCloseTo(0.5 - Math.abs(by), 9);
        expect(high.proportion).toBeCloseTo(0.5 + Math.abs(by), 9);
      }
      for (const { start, end } of strands) expect(Number(start.edge)).toBeLessThan(Number(end.edge));
    }),
    { numRuns: 300, seed: 3 },
  );
});

describe('settings that can’t be drawn give no strands, which is what the user is told', () => {
  test.each([
    { sides: 3, angle: 85, drawable: 90 },
    { sides: 4, angle: 45, drawable: 56 },
    { sides: 5, angle: 36, drawable: 39 },
  ])('an Extended Rosette on $sides sides at $angle degrees', ({ sides, angle, drawable }) => {
    const { angle: range, depth } = MOTIF_PARAMETERS.extendedRosette(sides);
    expect(angle).toBeGreaterThanOrEqual(range.min);
    const at = (degree: number) =>
      draw(
        { kind: 'regular', sides },
        { kind: 'extendedRosette', angle: degrees(degree), depth: depth.initial },
      );
    // The strands go away from the middle there, and never meet their mirror images.
    expect(at(angle)).toEqual([]);
    expect(at(drawable)).toHaveLength(sides);
  });

  test('a Hankin motif at 90 degrees, or a flat one with an offset of 0.5 on a triangle', () => {
    const hankin = (sides: number, angle: number, offset: number) =>
      draw({ kind: 'regular', sides }, { kind: 'hankin', angle: degrees(angle), offset });
    for (const sides of [3, 4, 6, 12]) {
      // Pairs need rays that lean to opposite sides, and these stand upright.
      expect(hankin(sides, 90, 0.1)).toEqual([]);
      expect(hankin(sides, 89.9, 0.1)).toHaveLength(sides);
    }
    // These begin in the corners and lean outwards, away from each other.
    expect(hankin(3, 20, 0.5)).toEqual([]);
    expect(hankin(3, 40, 0.5)).toHaveLength(3);
  });
});

test('a definition is only worked out once', () => {
  const def = {
    id: tileDefId('tile'),
    shape: { kind: 'regular', sides: 6 },
    motif: { kind: 'star', angle: degrees(75), depth: 2 },
  } as const;
  expect(generateStrands(def)).toBe(generateStrands(def));
  expect(generateStrands({ ...def, motif: { kind: 'none' } })).toEqual([]);
  expect(generateStrands({ ...def, motif: { kind: 'infer' } })).toEqual([]);
});
