import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { defined } from '../../src/core/brand.ts';
import { type TypedTile, typedTileDef } from '../../src/core/commands/newTileDef.ts';
import { applySuggestions, suggestValues } from '../../src/core/commands/suggestValues.ts';
import { parseList, parseNumber } from '../../src/core/exact/expression.ts';
import { lengthValue } from '../../src/core/exact/length.ts';
import { roundTo } from '../../src/core/geometry/numeric.ts';
import { distance } from '../../src/core/geometry/vector.ts';
import { shapeVertices } from '../../src/core/model/shape.ts';
import type { ExactShape, TileDef, TileShape } from '../../src/core/model/tile.ts';
import { idSource, openExact } from '../support/compare.ts';
import { DESIGNS } from '../support/recordings.ts';

const kindOf = (typed: TypedTile): string => {
  const def = typedTileDef(typed, idSource());
  return def.ok ? def.value.shape.kind : def.error.kind;
};

/** "length 1, 3: phi" */
const suggested = (lengths: string, angles = '', palette: readonly TileDef[] = []): readonly string[] =>
  suggestValues({ lengths, angles }, palette).suggestions.map(
    ({ field, entries, text }) => `${field.slice(0, -1)} ${entries.join(', ')}: ${text}`,
  );

describe('a rounded number', () => {
  test.each([
    ['1.62', 'phi'],
    ['1.618', 'phi'],
    ['1.6180', 'phi'],
    ['1.61', 'phi'],
    ['0.62', '1/phi'],
    ['0.618', '1/phi'],
    ['1.41', 'sqrt(2)'],
    ['1.414', 'sqrt(2)'],
    ['1.73', 'sqrt(3)'],
    ['.707', 'sqrt(2)/2'],
    ['0.866', 'sqrt(3)/2'],
    ['2.41', '1 + sqrt(2)'],
    ['2.83', '2*sqrt(2)'],
    ['0.33', '1/3'],
    ['1.667', '5/3'],
    ['2.236', 'sqrt(5)'],
  ])('%s is probably %s', (typed, text) => {
    expect(suggested(`[1, ${typed}, 1, ${typed}]`)).toEqual([`length 1, 3: ${text}`]);
  });

  test.each([
    ['51.43', '360/7'],
    ['51.4', '360/7'],
    ['51.4286', '360/7'],
    ['128.57', '900/7'],
    ['32.73', '360/11'],
  ])('%s degrees is probably %s', (typed, text) => {
    expect(suggested('', `[${typed}, 90, 90]`)).toEqual([`angle 0: ${text}`]);
  });

  test('is found however the list is written, and the rest of the text stays', () => {
    const typed = { lengths: '1, 1.62 , 1, 1.62,', angles: '51.43°,128.57 °, 51.43°, 128.57°' };
    const { suggestions, closes } = suggestValues(typed);
    expect(closes).toBe(true);
    expect(applySuggestions(typed, suggestions)).toEqual({
      lengths: '1, phi , 1, phi,',
      angles: '360/7,900/7, 360/7, 900/7',
    });
  });

  test('comes with its exact value', () => {
    const { suggestions } = suggestValues({ lengths: '[1, 1.62, 1, 1.62]', angles: '[51.43, 1]' });
    expect(suggestions).toEqual([
      { field: 'angles', entries: [0], text: '360/7', value: 360 / 7 },
      { field: 'lengths', entries: [1, 3], text: 'phi', value: expect.closeTo((1 + Math.sqrt(5)) / 2, 12) },
    ]);
  });

  test('can have a side of another tile in the palette in its place', () => {
    const palette = openExact('old/mandala_cropped').palette;
    expect(suggested('[1.11, 1, 1.11, 1]')).toEqual([]);
    expect(suggested('[1.11, 1, 1.11, 1]', '', palette)).toEqual([
      'length 0, 2: 2 + 2*cos(18) - phi - 2*cos(54)',
    ]);
  });
});

describe('nothing is suggested', () => {
  test.each([
    '1',
    '2',
    '1.5',
    '1.25',
    '0.35',
    '1.05',
    '1.10',
    '1.23456',
    '1.620',
    '1.01',
    '1.9',
    '0.99',
    '2.51',
    // 2 - sqrt(2) is 0.5858 and 1/sqrt(3) is 0.5774.
    '0.58',
    // 19/6 and 23/6.
    '3.17',
    '3.83',
    // 3*sqrt(2) - 3.
    '1.243',
  ])('for a length of %s', (typed) => {
    expect(suggested(`[1, ${typed}, 1, ${typed}]`)).toEqual([]);
  });

  // 540/13 is 41.538, and 1800/13 is 138.46.
  test.each(['60', '67.5', '11.25', '36.87', '53.13', '29.99', '51', '100.1', '41.5', '138.4'])(
    'for an angle of %s degrees',
    (typed) => {
      expect(suggested('', `[${typed}, 90, 90]`)).toEqual([]);
    },
  );

  test('for a side that goes with other angles than the tile has', () => {
    expect(suggested('[1, 1.24, 1, 1.24]')).toEqual(['length 1, 3: 2/phi']);
    expect(suggested('[1, 1.24, 1, 1.24]', '[45, 135, 45, 135]')).toEqual([]);
  });

  test('for numbers that are already exact, or part of an expression', () => {
    expect(suggested('[1, phi, 1, phi]')).toEqual([]);
    expect(suggested('[1, 1.62*1, 1, 1.62*1]')).toEqual([]);
    expect(suggested('', '[360/7, 900/7, 360/7, 900/7]')).toEqual([]);
  });

  test('for a list with a mistake in it. The other one is looked at', () => {
    expect(suggested('[1, 1.62', '')).toEqual([]);
    expect(suggested('[1, 1.62', '[51.43, 1, 2]')).toEqual(['angle 0: 360/7']);
    expect(suggested('', '')).toEqual([]);
  });

  test('for a number that is round enough to be meant, although there is a cosine close to it', () => {
    expect(suggested('[1, 1.247, 1, 1.247]', '[360/7, 900/7, 360/7, 900/7]')).toEqual([
      'length 1, 3: 2*cos(360/7)',
    ]);
    expect(suggested('[1, 1.25, 1, 1.25]', '[360/7, 900/7, 360/7, 900/7]')).toEqual([]);
  });

  test('that would make a tile unacceptable', () => {
    // Off by 2.45 px, and by 2.55 px with φ.
    const typed = { lengths: '[1.62, 1, 1.669, 1]', angles: '' };
    expect(kindOf(typed)).toBe('measured');
    expect(kindOf({ ...typed, lengths: '[phi, 1, 1.669, 1]' })).toBe('doesNotClose');
    expect(suggestValues(typed)).toEqual({ suggestions: [], closes: false });
  });

  test('for something that is not a decimal, even if the outline would close with another number', () => {
    // sqrt(phi) is 1.27202, and 1.272 is missing.
    const typed = { lengths: '[2, 1, 0.728, 1, sqrt(phi), 2]', angles: '[90, 90, 270, 90, 90, 90]' };
    expect(kindOf(typed)).toBe('measured');
    expect(suggestValues(typed)).toEqual({ suggestions: [], closes: false });
  });

  test('that would take an outline further from closing', () => {
    // The last side is 0.6102 long, and 1/phi is 0.618.
    const triangle = { lengths: '[1, 0.8, 0.61]', angles: '[37.6, 89.4, 53]' };
    expect(suggestValues(triangle)).toEqual({ suggestions: [], closes: false });
    // As typed, the angles add up to 360 degrees, but 900/7 and 51.53 don't.
    const rhomb = { lengths: '', angles: '[51.43, 128.57, 51.47, 128.53]' };
    expect(suggestValues(rhomb)).toEqual({ suggestions: [], closes: false });
  });

  test('that would open an outline which closes', () => {
    // 1.62 = 1.1 + 0.52. With φ, the short side would have to be a number that nobody means.
    const typed = { lengths: '[1.62, 1, 1.1, 1, 0.52, 2]', angles: '[90, 90, 270, 90, 90, 90]' };
    expect(kindOf(typed)).toBe('exact');
    expect(suggestValues(typed)).toEqual({ suggestions: [], closes: false });
  });
});

describe('an outline that closes only with the exact values', () => {
  const closing = (lengths: string, angles: string) => {
    const typed = { lengths, angles };
    const { suggestions, closes } = suggestValues(typed);
    expect(closes).toBe(true);
    expect(kindOf(typed)).not.toBe('exact');
    expect(kindOf(applySuggestions(typed, suggestions))).toBe('exact');
    return suggested(lengths, angles);
  };

  test('says so', () => {
    expect(closing('[1.62, 1, 1, 1.62]', '[72, 144, 72, 72]')).toEqual(['length 0, 3: phi']);
    expect(closing('', '[51.43, 128.57, 51.43, 128.57]')).toEqual(['angle 0, 2: 360/7', 'angle 1, 3: 900/7']);
    expect(closing('[1, 1.41, 1]', '[45, 45, 90]')).toEqual(['length 1: sqrt(2)']);
  });

  test('works out only sides that may be rounded, not the 1', () => {
    expect(closing('[1, 0.577, 0.577]', '[30, 120, 30]')).toEqual(['length 1, 2: sqrt(3)/3']);
    expect(closing('[0.577, 1, 0.577]', '[30, 30, 120]')).toEqual(['length 0, 2: sqrt(3)/3']);
  });

  test('makes values likely that would not be suggested otherwise', () => {
    expect(closing('[1.6, 1, 1, 1.6]', '[72, 144, 72, 72]')).toEqual(['length 0, 3: phi']);
    expect(closing('[1, 0.7652, 1]', '[67.5, 67.5, 45]')).toEqual(['length 1: 2*cos(67.5)']);
    // The pentagon in starter/57. No list has its first side, but it follows from the others.
    expect(closing('[0.696, 1, 1, 1, 1]', '[115.71, 102.86, 102.86, 102.86, 115.71]')).toEqual([
      'angle 0, 4: 810/7',
      'angle 1, 2, 3: 720/7',
      'length 0: 2*cos(270/7) - 2*cos(450/7)',
    ]);
  });

  test('still has likely values for the sides that it would close without', () => {
    // A house, with walls of any height.
    expect(closing('[0.7652, 1.62, 1, 1, 1.62]', '[90, 157.5, 45, 157.5, 90]')).toEqual([
      'length 0: 2*cos(67.5)',
      'length 1, 4: phi',
    ]);
  });

  test('can be one that was refused as typed', () => {
    const angles = `[${Array(14).fill('154.2')}]`;
    expect(kindOf({ lengths: '', angles })).toBe('wrongAngleSum');
    expect(closing('', angles)).toEqual([`angle ${[...Array(14).keys()].join(', ')}: 1080/7`]);
  });
});

/** Every exact shape in the bundled designs that isn't a regular polygon. */
const SHAPES = new Map<string, ExactShape>();
for (const { shape } of DESIGNS.flatMap((name) => openExact(name).palette)) {
  if (shape.kind === 'exact') SHAPES.set(JSON.stringify(shape), shape);
}
function typedWith(decimals: number, { lengths, angles }: ExactShape): TypedTile {
  const list = (values: readonly number[]) => JSON.stringify(values.map((value) => roundTo(value, decimals)));
  const degrees = angles.map(({ num, den }) => (180 * num) / den);
  return {
    lengths: list(lengths.map(lengthValue)),
    angles: list([...degrees.slice(1), ...degrees.slice(0, 1)]),
  };
}
const isSame = (a: TileShape, b: TileShape) => {
  const others = shapeVertices(b);
  return shapeVertices(a).every((vertex, i) => distance(vertex, defined(others[i], 'vertex')) < 1e-4);
};

test.each([
  // The missing one has a side of 1.1085 that nothing tells, see above.
  [4, 1],
  [3, 1],
  // Also the square with sides of 0.779, and the pentagon with one of 0.696.
  [2, 3],
])('with %d decimals, all shapes in the bundled designs are found but %d', (decimals, missing) => {
  expect(SHAPES.size).toBe(35);
  const lost = [...SHAPES.values()].filter((shape) => {
    const typed = typedWith(decimals, shape);
    const def = typedTileDef(applySuggestions(typed, suggestValues(typed).suggestions), idSource());
    return !(def.ok && def.value.shape.kind === 'exact' && isSame(def.value.shape, shape));
  });
  expect(lost).toHaveLength(missing);
});

test('suggestions are close to what was typed, say what they mean, and never make a tile worse', async () => {
  const length = fc.oneof(
    fc.integer({ min: 20, max: 400 }).map((n) => String(n / 100)),
    fc.constantFrom('1', '2', '1.6', '1.62', '1.618', '1.41', '1.414', '1.73', '0.62', 'phi', 'sqrt(phi)'),
  );
  const angle = fc.oneof(
    fc.integer({ min: 100, max: 2600 }).map((n) => String(n / 10)),
    fc.constantFrom('90', '72', '36', '51.43', '51.4', '128.57', '360/7', '270'),
  );
  /** Rounded tiles from the bundled designs, parallelograms, and lists that hardly ever make a tile. */
  const tile: fc.Arbitrary<TypedTile> = fc.oneof(
    fc
      .tuple(fc.integer({ min: 1, max: 5 }), fc.constantFrom(...SHAPES.values()))
      .map(([decimals, shape]) => typedWith(decimals, shape)),
    fc.tuple(length, length, angle).map(([a, b, corner]) => ({
      lengths: `[${a}, ${b}, ${a}, ${b}]`,
      angles: `[${corner}, 180 - ${corner}, ${corner}, 180 - ${corner}]`,
    })),
    fc.tuple(length, length).map(([a, b]) => ({ lengths: `[${a},${b},${a} ,${b}]`, angles: '' })),
    fc
      .tuple(fc.array(length, { maxLength: 6 }), fc.array(angle, { maxLength: 6 }))
      .map(([lengths, angles]) => ({ lengths: `[${lengths}]`, angles: `[${angles}]` })),
  );
  const RANKS = ['measured', 'exact'];
  const seen = { suggestions: 0, closes: 0 };
  await fc.assert(
    fc.property(tile, (typed) => {
      const { suggestions, closes } = suggestValues(typed);
      const improved = applySuggestions(typed, suggestions);
      for (const { field, entries, text, value } of suggestions) {
        seen.suggestions++;
        const number = parseNumber(text);
        expect(number.ok && number.value.value).toBeCloseTo(value, 9);
        const [before, after] = [parseList(typed[field]), parseList(improved[field])];
        for (const entry of entries) {
          expect(Math.abs(value - ((before.ok && before.value[entry]?.value) || 0))).toBeLessThan(0.1);
          expect(after.ok && after.value[entry]?.value).toBeCloseTo(value, 9);
        }
      }
      const [before, after] = [kindOf(typed), kindOf(improved)];
      expect(RANKS.indexOf(after)).toBeGreaterThanOrEqual(RANKS.indexOf(before));
      expect(closes).toBe(before !== 'exact' && after === 'exact');
      if (closes) seen.closes++;
    }),
    { numRuns: 1500 },
  );
  expect(seen.suggestions).toBeGreaterThan(500);
  expect(seen.closes).toBeGreaterThan(20);
});

test('whatever is typed, nothing fails', async () => {
  const entry = fc.constantFrom(
    '1',
    '1.62',
    '0.7',
    '90',
    '89.99',
    'phi',
    'sqrt(2)',
    '1/0',
    '-1',
    '1e9',
    '1e-9',
    'x',
  );
  const text = fc.oneof(
    { arbitrary: fc.array(entry, { maxLength: 6 }).map((list) => `[${list}]`), weight: 5 },
    { arbitrary: fc.constantFrom('', '[', '[1,1,1', '[1 1]', '{}', '[90,90,90,90]', '[1,1,1,1]'), weight: 1 },
  );
  await fc.assert(
    fc.property(text, text, (lengths, angles) => {
      const typed = { lengths, angles };
      const { suggestions } = suggestValues(typed);
      if (kindOf(typed) !== 'exact') return;
      expect(kindOf(applySuggestions(typed, suggestions))).toBe('exact');
    }),
    { numRuns: 2000 },
  );
});
