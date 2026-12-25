import { describe, expect, test } from 'vitest';
import { defined } from '../../src/core/brand.ts';
import {
  REGULAR_SIDES,
  regularTileDef,
  type TypedTileError,
  typedTileDef,
} from '../../src/core/commands/newTileDef.ts';
import { edgeLengthOf, isRegular, shapeEdges, shapeVertices } from '../../src/core/model/shape.ts';
import type { TileDef } from '../../src/core/model/tile.ts';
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
  'misses closing by 3 px': { kind: 'doesNotClose' },
  'both fields blank': { kind: 'blank' },
  'lengths are not JSON': { kind: 'notJson', field: 'lengths' },
  'angles are only a space': { kind: 'notJson', field: 'angles' },
  'lengths are not an array': { kind: 'notAList', field: 'lengths' },
  'angles are not an array': { kind: 'notAList', field: 'angles' },
  'two lengths': { kind: 'tooFewSides', field: 'lengths' },
  'two angles': { kind: 'tooFewSides', field: 'angles' },
  'a length in quotes': { kind: 'notANumber', field: 'lengths', index: 1 },
  'an infinite length': { kind: 'notANumber', field: 'lengths', index: 1 },
  'an angle in quotes': { kind: 'notANumber', field: 'angles', index: 1 },
  'a length of 0': { kind: 'lengthNotPositive', index: 1 },
  'a negative length': { kind: 'lengthNotPositive', index: 1 },
  'an angle of 0': { kind: 'angleOutOfRange', index: 0 },
  'an angle of 360': { kind: 'angleOutOfRange', index: 0 },
  'more lengths than angles': { kind: 'differentCounts', lengths: 4, angles: 3 },
  'angles do not add up': { kind: 'wrongAngleSum', sum: 350, expected: 360 },
  'lengths do not close': { kind: 'doesNotClose' },
  'both arrays wrong: angles are checked first': { kind: 'tooFewSides', field: 'angles' },
};

describe('typed tiles', () => {
  test('every recorded mistake is in the list', () => {
    const refused = recorded.typed.filter((typed) => typed.alert !== undefined).map((typed) => typed.about);
    expect(Object.keys(MISTAKES).sort()).toEqual(refused.sort());
  });

  test.each(recorded.typed)('$about', (typed) => {
    const def = typedTileDef(typed, idSource());
    if (typed.shape) {
      if (!def.ok) throw new Error(`Refused: ${def.error.kind}`);
      expectShape(def.value, typed.shape);
    } else {
      expect(def).toEqual({ ok: false, error: MISTAKES[typed.about] });
    }
  });
});
