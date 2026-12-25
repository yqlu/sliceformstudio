import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { defined } from '../../src/core/brand.ts';
import {
  REGULAR_SIDES,
  regularTileDef,
  type TypedTileError,
  typedTileDef,
} from '../../src/core/commands/newTileDef.ts';
import { exactLength, UNIT } from '../../src/core/exact/length.ts';
import { piFraction } from '../../src/core/exact/ring.ts';
import { toRadians } from '../../src/core/geometry/numeric.ts';
import {
  centered,
  edgeLengthOf,
  isRegular,
  shapeEdges,
  shapeVertices,
  walkPolygon,
} from '../../src/core/model/shape.ts';
import type { ExactShape, TileDef } from '../../src/core/model/tile.ts';
import { expectNear, expectPoint, idSource } from '../support/compare.ts';
import { recordedScenario, type XY } from '../support/recordings.ts';

interface RecordedShape {
  readonly vertices: readonly (readonly [x: number, y: number, angle: number])[];
  readonly edges: readonly { readonly ends: readonly [XY, XY]; readonly length: number }[];
  readonly isRegular: boolean;
}
interface RecordedTyped {
  readonly about: string;
  readonly lengths: string;
  readonly angles: string;
  readonly shape?: RecordedShape;
  readonly alert?: string;
}
const recorded = recordedScenario<{
  regular: readonly { readonly sides: number; readonly shape: RecordedShape }[];
  typed: readonly RecordedTyped[];
}>('shapes');

function expectShape({ shape, motif }: TileDef, wanted: RecordedShape): void {
  expect(motif).toEqual({ kind: 'none' });
  const vertices = shapeVertices(shape);
  const edges = shapeEdges(shape);
  expect(vertices).toHaveLength(wanted.vertices.length);
  wanted.vertices.forEach(([x, y], i) => {
    expectPoint(defined(vertices[i], 'vertex'), [x, y], 1e-6, `vertex ${i}`);
  });
  wanted.edges.forEach(({ ends, length }, i) => {
    const edge = defined(edges[i], 'edge');
    expectPoint(edge[0], ends[0], 1e-6, `start of edge ${i}`);
    expectPoint(edge[1], ends[1], 1e-6, `end of edge ${i}`);
    expectNear(edgeLengthOf(edge), length, 2e-6, `length of edge ${i}`);
  });
  expect(isRegular(shape)).toBe(wanted.isRegular);
}

test('regular polygons have the recorded shapes', () => {
  expect(recorded.regular.map(({ sides }) => sides)).toEqual(
    Array.from({ length: 16 }, (_, i) => REGULAR_SIDES.min + i),
  );
  for (const { sides, shape } of recorded.regular) {
    const def = regularTileDef(sides, idSource());
    if (!def.ok) throw new Error(`${sides} sides were refused`);
    expectShape(def.value, shape);
  }
});

test.each([2, 19, 4.5, Number.NaN])('a regular polygon cannot have %d sides', (sides) => {
  expect(regularTileDef(sides, idSource())).toEqual({ ok: false, error: { kind: 'sidesOutOfRange' } });
});

/** What each recorded mistake is called now. The legacy app has the same message for some of them. */
const MISTAKES: Readonly<Record<string, TypedTileError>> = {
  'angles add up to 0.6 degrees too much': { kind: 'wrongAngleSum', sum: 360.6, expected: 360 },
  'misses closing by 3 px': { kind: 'doesNotClose', gap: expect.closeTo(0.06, 9) },
  'both fields blank': { kind: 'blank' },
  'lengths are not an array': { kind: 'tooFewSides', field: 'lengths' },
  'angles are not an array': { kind: 'unexpected', field: 'angles', at: 0 },
  'two lengths': { kind: 'tooFewSides', field: 'lengths' },
  'two angles': { kind: 'tooFewSides', field: 'angles' },
  'a length in quotes': { kind: 'unexpected', field: 'lengths', at: 3 },
  'an infinite length': { kind: 'tooLarge', field: 'lengths', at: 3 },
  'an angle in quotes': { kind: 'unexpected', field: 'angles', at: 4 },
  'a length of 0': { kind: 'lengthNotPositive', field: 'lengths', at: 3, index: 1 },
  'a negative length': { kind: 'lengthNotPositive', field: 'lengths', at: 3, index: 1 },
  'an angle of 0': { kind: 'angleOutOfRange', field: 'angles', at: 1, index: 0 },
  'an angle of 360': { kind: 'angleOutOfRange', field: 'angles', at: 1, index: 0 },
  'more lengths than angles': { kind: 'differentCounts', lengths: 4, angles: 3 },
  'angles do not add up': { kind: 'wrongAngleSum', sum: 350, expected: 360 },
  'lengths do not close': { kind: 'doesNotClose', gap: expect.closeTo(Math.hypot(2, 2), 9) },
  'both arrays wrong: angles are checked first': { kind: 'tooFewSides', field: 'angles' },
};

/** Refused by the legacy app. The first one is typed without square brackets. Both mean a square. */
const SQUARES = ['lengths are not JSON', 'angles are only a space'];

describe('typed tiles', () => {
  test('every recorded mistake is in one of the lists', () => {
    const refused = recorded.typed.filter((typed) => typed.alert !== undefined).map((typed) => typed.about);
    expect([...Object.keys(MISTAKES), ...SQUARES].sort()).toEqual(refused.sort());
  });

  test.each(recorded.typed)('$about', (typed) => {
    const def = typedTileDef(typed, idSource());
    if (typed.shape) {
      if (!def.ok) throw new Error(`Refused: ${def.error.kind}`);
      expectShape(def.value, typed.shape);
    } else if (SQUARES.includes(typed.about)) {
      expect(def).toEqual(typedTileDef({ lengths: '[1,1,1,1]', angles: '' }, idSource()));
    } else {
      expect(def).toEqual({ ok: false, error: MISTAKES[typed.about] });
    }
  });
});

/** What was typed, and the shape, which has to be exact. */
function exactShape(lengths: string, angles = ''): ExactShape {
  const def = typedTileDef({ lengths, angles }, idSource());
  if (!def.ok) throw new Error(`Refused: ${def.error.kind}`);
  const { shape } = def.value;
  if (shape.kind !== 'exact') throw new Error(`${lengths} ${angles} is ${shape.kind}`);
  return shape;
}
const kindOf = (lengths: string, angles = ''): string => {
  const def = typedTileDef({ lengths, angles }, idSource());
  return def.ok ? def.value.shape.kind : def.error.kind;
};
const PHI = exactLength(0, [{ coeff: 1, angle: piFraction(1, 5) }]);

describe('the shape of a typed tile', () => {
  test('is exact if the outline closes exactly', () => {
    expect(exactShape('[1, phi, 1, phi]')).toEqual({
      kind: 'exact',
      angles: Array.from({ length: 4 }, () => ({ num: 1, den: 2 })),
      lengths: [UNIT, PHI, UNIT, PHI],
    });
    // Angles are typed for the end of each edge, and stored for its start.
    expect(exactShape('[phi, 1, 1, phi]', '[72, 144, 72, 72]').angles).toEqual([
      { num: 2, den: 5 },
      { num: 2, den: 5 },
      { num: 4, den: 5 },
      { num: 2, den: 5 },
    ]);
    const heptagon = exactShape('', JSON.stringify(Array(7).fill('900/7')).replaceAll('"', ''));
    expect(heptagon.angles).toEqual(Array(7).fill({ num: 5, den: 7 }));
    expect(exactShape('[1, 1.25, 1, 5/4]').lengths[1]).toEqual(exactLength(5, [], 4));
  });

  test('has sides that follow from others in any way of writing them', () => {
    exactShape('[1, 1/(2*sin(22.5)), 1/(2*sin(22.5))]', '[67.5, 45, 67.5]');
    exactShape('[1, 1, sqrt(2)]', '[90, 45, 45]');
    exactShape('[2, tan(60)*2, 4]', '[90, 30, 60]');
    // The pentagon in starter/57.
    exactShape('[2*cos(270/7) - 2*cos(450/7), 1, 1, 1, 1]', '[810/7, 720/7, 720/7, 720/7, 810/7]');
  });

  test.each(recorded.typed.filter(({ shape }) => shape))('is what it was: $about', (typed) => {
    const measured = [
      'four different angles',
      'kite with rounded lengths',
      'dart, concave',
      'rounded angles',
      'angles add up to 0.5 degrees too much',
      'misses closing by 2 px',
      'misses closing by 2 px in x and in y',
    ];
    expect(kindOf(typed.lengths, typed.angles)).toBe(measured.includes(typed.about) ? 'measured' : 'exact');
  });

  test('is measured if it has numbers that no ring contains', () => {
    expect(kindOf('[1, sqrt(phi), 1, sqrt(phi)]')).toBe('measured');
    expect(kindOf('[1, 1.234567, 1, 1.234567]')).toBe('measured');
    expect(kindOf('', '[90.01, 89.99, 90.01, 89.99]')).toBe('measured');
    expect(kindOf('', '[30*phi, 180 - 30*phi, 30*phi, 180 - 30*phi]')).toBe('measured');
  });

  test('is measured if one side and one angle are not exact, although the others alone make a square', () => {
    const typed = { lengths: '[1, 1, 1, 1, 0.01234567]', angles: '[90, 90, 90, 90, 180.00001]' };
    const def = typedTileDef(typed, idSource());
    expect(def.ok && shapeVertices(def.value.shape)).toHaveLength(5);
    expect(kindOf(typed.lengths, typed.angles)).toBe('measured');
  });

  test('is refused if the outline is too far from closing, or if a number is out of range', () => {
    expect(kindOf('[1, phi, 1, sqrt(2)]')).toBe('doesNotClose');
    expect(kindOf('', '[360/7, 360/7, 360/7]')).toBe('wrongAngleSum');
    expect(kindOf('[1, 1 - phi, 1, 1 - phi]')).toBe('lengthNotPositive');
    expect(kindOf('', '[360/7 + 360, 1, 1]')).toBe('angleOutOfRange');
    expect(kindOf('[1, phi*phi - phi - 1, 1, 1]')).toBe('lengthNotPositive');
    expect(kindOf('[1, 1e6, 1, 1e6]')).toBe('exact');
    expect(kindOf('[1, 1e7, 1, 1e7]')).toBe('lengthTooLarge');
  });

  test('is in the same place as with rounded numbers', async () => {
    const side = fc.integer({ min: 1, max: 400 }).map((n) => n / 100);
    const corner = fc.integer({ min: 10, max: 170 });
    await fc.assert(
      fc.property(side, side, corner, (a, b, angle) => {
        const lengths = [a, b, a, b];
        const angles = [angle, 180 - angle, angle, 180 - angle];
        const { shape } = typedParallelogram(lengths, angles);
        expect(shape.kind).toBe('exact');
        const corners = angles.map((_, i) => toRadians(defined(angles.at(i - 1), 'angle')));
        const rounded = centered(walkPolygon(lengths, corners).slice(0, -1));
        shapeVertices(shape).forEach((vertex, i) => {
          const { x, y } = defined(rounded[i], 'vertex');
          expectPoint(vertex, [x, y], 1.5e-6, `vertex ${i}`);
        });
      }),
      { numRuns: 300 },
    );
  });
});

function typedParallelogram(lengths: readonly number[], angles: readonly number[]): TileDef {
  const typed = { lengths: JSON.stringify(lengths), angles: JSON.stringify(angles) };
  const def = typedTileDef(typed, idSource());
  if (!def.ok) throw new Error(def.error.kind);
  return def.value;
}
