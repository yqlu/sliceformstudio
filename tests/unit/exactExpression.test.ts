import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import {
  type ExpressionError,
  parseList,
  parseNumber,
  type TypedNumber,
} from '../../src/core/exact/expression.ts';
import { exactLength, lengthValue, lengthVector } from '../../src/core/exact/length.ts';
import { angleText, lengthText } from '../../src/core/exact/notation.ts';
import { asAngle, asFraction, asLength, isZero } from '../../src/core/exact/number.ts';
import { type ExactLength, piFraction } from '../../src/core/exact/ring.ts';
import { anySize, lengthIn, ORDERS } from '../support/exact.ts';

const cosine = (degrees: number, coeff = 1) => ({ coeff, angle: piFraction(degrees, 180) });

function read(text: string): TypedNumber {
  const number = parseNumber(text);
  if (!number.ok) throw new Error(`${text}: ${number.error.kind} at ${number.error.at}`);
  return number.value;
}
const lengthOf = (text: string): ExactLength | null => {
  const { exact } = read(text);
  return exact && asLength(exact);
};

describe('a typed number', () => {
  test.each<[string, ExactLength]>([
    ['3', exactLength(3)],
    ['1.62', exactLength(81, [], 50)],
    ['.5', exactLength(1, [], 2)],
    ['2.', exactLength(2)],
    ['1.5e1', exactLength(15)],
    ['25E-1', exactLength(5, [], 2)],
    ['007', exactLength(7)],
    ['phi', exactLength(0, [cosine(36)])],
    [' PHI ', exactLength(0, [cosine(36)])],
    ['1/phi', exactLength(-1, [cosine(36)])],
    ['2*cos(36)', exactLength(0, [cosine(36)])],
    ['(1 + sqrt(5)) / 2', exactLength(0, [cosine(36)])],
    ['sqrt(2)', exactLength(0, [cosine(45)])],
    ['1/sqrt(2)', exactLength(0, [cosine(45)], 2)],
    ['sqrt(3)/2', exactLength(0, [cosine(30)], 2)],
    ['sin(60)', exactLength(0, [cosine(30)], 2)],
    ['tan(22.5)', exactLength(-1, [cosine(45)])],
    ['cos(60)', exactLength(1, [], 2)],
    [
      '2*cos(360/7)',
      exactLength(
        0,
        [cosine(360 / 7)].map(() => ({ coeff: 1, angle: piFraction(2, 7) })),
      ),
    ],
    ['0.1 + 0.2', exactLength(3, [], 10)],
    ['2 + 3 * 4', exactLength(14)],
    ['(2 + 3) * 4', exactLength(20)],
    ['7 - 2 - 1', exactLength(4)],
    ['12 / 3 / 2', exactLength(2)],
    ['12 / (3 / 2)', exactLength(8)],
    ['-2 + 5', exactLength(3)],
    ['2 * -3 + 10', exactLength(4)],
    ['--2', exactLength(2)],
    ['phi*phi - phi', exactLength(1)],
    ['sqrt(0)+1', exactLength(1)],
    ['2phi', exactLength(0, [cosine(36, 2)])],
    ['2(1 + phi)', exactLength(2, [cosine(36, 2)])],
    ['φ', exactLength(0, [cosine(36)])],
    ['ϕ − Φ + 1', exactLength(1)],
    ['3 × 4 ÷ 2 · 5 ⋅ 1 – 1', exactLength(29)],
    ['√2/2', exactLength(0, [cosine(45)], 2)],
    ['1 + 2√(1 + 2)', exactLength(1, [cosine(30, 2)])],
    ['√2√2', exactLength(2)],
    ['90°', exactLength(90)],
    ['2cos(60 º)', exactLength(1)],
  ])('%s is exact', (text, wanted) => {
    expect(lengthOf(text)).toEqual(wanted);
    expect(read(text).value).toBeCloseTo(lengthValue(wanted), 12);
  });

  test('that is a plain decimal has the value that JavaScript gives it', async () => {
    const plain = fc.double({ min: 0, max: 1e6, noNaN: true }).map((x) => JSON.stringify(Math.abs(x)));
    await fc.assert(
      fc.property(plain, (text) => {
        expect(read(text).value).toBe(JSON.parse(text));
      }),
    );
  });

  test('is still a number if it can not be written with cosines', () => {
    expect(read('sqrt(phi)')).toMatchObject({ value: Math.sqrt(read('phi').value), exact: null });
    expect(read('cos(1/7)').exact).toBeNull();
    expect(read('cos(phi)').exact).toBeNull();
    expect(read('1 + sqrt(phi)*2').exact).toBeNull();
    expect(read('1e-400')).toMatchObject({ value: 0 });
    expect(read('1e-99999')).toMatchObject({ value: 0, exact: null });
    const fractions = Array.from({ length: 1000 }, (_, i) => `1/${i + 1}`);
    expect(read(fractions.join('+'))).toMatchObject({ value: expect.closeTo(7.4854709), exact: null });
  });

  test('is 0 where it should be, not almost 0', () => {
    for (const text of ['cos(90)', 'sin(180)', 'phi*phi - phi - 1', '0.1 + 0.2 - 0.3']) {
      const { value, exact } = read(text);
      expect(value, text).toBe(0);
      expect(exact && isZero(exact), text).toBe(true);
    }
  });

  test.each<[string, ExpressionError['kind'], number]>([
    ['', 'unexpected', 0],
    ['  ', 'unexpected', 2],
    ['1 +', 'unexpected', 3],
    ['1 + * 2', 'unexpected', 4],
    ['+1', 'unexpected', 0],
    ['2 3', 'unexpected', 2],
    ['2 phi', 'unexpected', 2],
    ['1/2phi', 'unexpected', 3],
    ['1/2√2', 'unexpected', 3],
    ['(1 + 2) (3)', 'unexpected', 8],
    ['1.2.3', 'unexpected', 3],
    ['1,62', 'unexpected', 1],
    ['(1 + 2', 'unexpected', 6],
    ['1 + 2)', 'unexpected', 5],
    ['()', 'unexpected', 1],
    ['sqrt 2', 'unexpected', 5],
    ['cos', 'unexpected', 3],
    ['"1"', 'unexpected', 0],
    ['1 + fi', 'unknownName', 4],
    ['2π', 'unknownName', 1],
    ['1e', 'unknownName', 1],
    ['2 + √', 'unexpected', 5],
    ['1 + √-2', 'noRoot', 4],
    ['constructor(1)', 'unknownName', 0],
    ['Infinity', 'unknownName', 0],
    ['1 / 0', 'divisionByZero', 4],
    ['3 / (phi*phi - phi - 1)', 'divisionByZero', 4],
    ['2 * tan(90)', 'divisionByZero', 4],
    ['1 + sqrt(1 - 2)', 'noRoot', 4],
    ['1 + 1e999', 'tooLarge', 4],
    ['1 + 1e200 * 1e200', 'tooLarge', 4],
    [`${'('.repeat(101)}1`, 'tooDeep', 100],
    [`${'-'.repeat(5000)}1`, 'tooDeep', 100],
  ])('%s is a mistake: %s', (text, kind, at) => {
    expect(parseNumber(text)).toEqual({ ok: false, error: { kind, at } });
  });
});

/** An expression and what it comes to, without the parser's help. */
interface Sample {
  readonly text: string;
  readonly value: number;
}
const { tree: anyExpression } = fc.letrec<{ tree: Sample; leaf: Sample; node: Sample }>((tie) => ({
  leaf: fc.oneof(
    fc.integer({ min: 0, max: 30 }).map((n) => ({ text: String(n), value: n })),
    fc.integer({ min: 0, max: 999 }).map((n) => ({ text: String(n / 100), value: n / 100 })),
    fc.constant({ text: 'phi', value: (1 + Math.sqrt(5)) / 2 }),
    fc.constantFrom(2, 3, 5, 6, 10).map((n) => ({ text: `sqrt(${n})`, value: Math.sqrt(n) })),
    fc
      .constantFrom(18, 30, 36, 45, 54, 72, 120, 252)
      .map((n) => ({ text: `cos( ${n})`, value: Math.cos((n * Math.PI) / 180) })),
  ),
  node: fc.tuple(tie('tree'), fc.constantFrom('+', '-', '*', '/'), tie('tree')).map(([a, sign, b]) => ({
    text: `(${a.text}) ${sign}(${b.text} )`,
    value: apply(a.value, sign, b.value),
  })),
  tree: fc.oneof({ maxDepth: 3 }, tie('leaf'), tie('node')),
}));
function apply(a: number, sign: string, b: number): number {
  if (sign === '+') return a + b;
  if (sign === '-') return a - b;
  return sign === '*' ? a * b : a / b;
}

test('any expression has the right value, rounded and exact', async () => {
  let exact = 0;
  await fc.assert(
    fc.property(anyExpression, ({ text, value }) => {
      const number = parseNumber(text);
      if (!number.ok) {
        // Close to 0, only the exact number says whether it is 0.
        expect(number.error.kind).toBe('divisionByZero');
        return;
      }
      if (!Number.isFinite(value) || Math.abs(value) > 1e6) return;
      expect(number.value.value).toBeCloseTo(value, 4);
      expect(number.value).toMatchObject({ from: 0, to: text.length });
      const length = number.value.exact && asLength(number.value.exact);
      if (length) exact++;
      if (length) expect(lengthValue(length)).toBeCloseTo(value, 4);
    }),
    { numRuns: 1000 },
  );
  expect(exact).toBeGreaterThan(500);
});

test('no text makes the parser fail in any other way than by naming the place of a mistake', async () => {
  const pieces = [
    '1',
    '2.5',
    '0',
    'phi',
    'sqrt',
    'cos',
    'tan',
    '(',
    ')',
    '[',
    ']',
    ',',
    '+',
    '-',
    '*',
    '/',
    ' ',
    '√',
    'φ',
    '°',
  ];
  const text = fc.oneof(
    fc.string({ maxLength: 20 }),
    fc
      .array(fc.constantFrom(...pieces, 'e9', '.', '"', '\n', 'é'), { maxLength: 15 })
      .map((all) => all.join('')),
  );
  await fc.assert(
    fc.property(text, (typed) => {
      for (const parse of [parseNumber, parseList]) {
        const result = parse(typed);
        if (result.ok) continue;
        expect(result.error.at).toBeGreaterThanOrEqual(0);
        expect(result.error.at).toBeLessThanOrEqual(typed.length);
      }
    }),
    { numRuns: 3000 },
  );
});

describe('a typed list', () => {
  test('knows where its entries are', () => {
    const text = '[ 1, 1.62 ,\n(phi + 1) *2]';
    const list = parseList(text);
    if (!list.ok) throw new Error(list.error.kind);
    expect(list.value.map(({ from, to }) => text.slice(from, to))).toEqual(['1', '1.62', '(phi + 1) *2']);
    expect(list.value.map(({ value }) => value)).toEqual([1, 1.62, 2 * (read('phi').value + 1)]);
  });

  test.each(['', ' ', '[]', ' [ ] '])('can be empty: "%s"', (text) => {
    expect(parseList(text)).toEqual({ ok: true, value: [] });
  });

  test.each(['[1,2,3]', '1,2,3', ' 1, 2, 3 ', '[1,2,3,]', '1,2,3, '])('can be written as %s', (text) => {
    const list = parseList(text);
    if (!list.ok) throw new Error(list.error.kind);
    expect(list.value.map(({ value, from, to }) => [value, text.slice(from, to)])).toEqual([
      [1, '1'],
      [2, '2'],
      [3, '3'],
    ]);
  });

  test('can have any number of entries', () => {
    const list = parseList(Array(500).fill('-(1 + phi)').join());
    expect(list.ok && list.value).toHaveLength(500);
  });

  test.each<[string, ExpressionError['kind'], number]>([
    ['{"0": 1}', 'unexpected', 0],
    ['[', 'unexpected', 1],
    ['[1', 'unexpected', 2],
    ['[1,', 'unexpected', 3],
    ['1, 2]', 'unexpected', 4],
    [',', 'unexpected', 0],
    ['[,]', 'unexpected', 1],
    ['[1,,2]', 'unexpected', 3],
    ['1,,', 'unexpected', 2],
    ['1 2', 'unexpected', 2],
    ['1 phi', 'unexpected', 2],
    ['[1;2]', 'unexpected', 2],
    ['[1] 2', 'unexpected', 4],
    ['[1, [2]]', 'unexpected', 4],
    ['[1, "2"]', 'unexpected', 4],
    ['[1, null]', 'unknownName', 4],
  ])('%s is a mistake: %s', (text, kind, at) => {
    expect(parseList(text)).toEqual({ ok: false, error: { kind, at } });
  });

  test('of plain numbers is read as JSON is', async () => {
    const numbers = fc.array(fc.double({ min: -1e9, max: 1e9, noNaN: true }), { maxLength: 8 });
    await fc.assert(
      fc.property(numbers, fc.constantFrom(undefined, 2, '\t'), (list, indent) => {
        const text = JSON.stringify(list, null, indent);
        const read = parseList(text);
        expect(read.ok && read.value.map(({ value }) => value + 0)).toEqual(
          list.map((x) => JSON.parse(JSON.stringify(x)) + 0),
        );
      }),
    );
  });
});

describe('the text for an exact number', () => {
  test.each<[ExactLength, string]>([
    [exactLength(1), '1'],
    [exactLength(0), '0'],
    [exactLength(81, [], 50), '1.62'],
    [exactLength(2, [], 3), '2/3'],
    [exactLength(1, [], 10_000), '0.0001'],
    [exactLength(-1, [cosine(36, 2)]), 'sqrt(5)'],
    [exactLength(2, [cosine(36, -4)], 3), '-2*sqrt(5)/3'],
    [exactLength(0, [cosine(36)]), 'phi'],
    [exactLength(0, [cosine(72)]), '1/phi'],
    [exactLength(0, [cosine(72, 3)], 2), '3/(2*phi)'],
    [exactLength(1, [cosine(72)], 2), '(1 + 1/phi)/2'],
    [exactLength(1, [cosine(45)]), '1 + sqrt(2)'],
    [exactLength(-1, [cosine(30, 2)]), '2*sqrt(3) - 1'],
    [exactLength(0, [cosine(30)], 2), 'sqrt(3)/2'],
    [exactLength(1, [cosine(36)], 2), '(1 + phi)/2'],
    [exactLength(0, [cosine(20)]), '2*cos(20)'],
    [exactLength(0, [cosine(20)], 2), 'cos(20)'],
    [exactLength(0, [{ coeff: -1, angle: piFraction(2, 7) }]), '-2*cos(360/7)'],
  ])('%o is short', (length, text) => {
    expect(lengthText(length)).toBe(text);
  });

  test('of a length is read as the same length', async () => {
    const lengths = anySize.chain((size) => fc.tuple(fc.constant(size), lengthIn(size)));
    await fc.assert(
      fc.property(lengths, ([size, length]) => {
        const again = lengthOf(lengthText(length));
        expect(again && lengthVector(again, size)).toEqual(lengthVector(length, size));
      }),
      { numRuns: 500 },
    );
  });

  test.each([
    [1, 2, '90'],
    [3, 8, '67.5'],
    [1, 16, '11.25'],
    [2, 7, '360/7'],
    [1, 32, '5.625'],
    [1, 64, '45/16'],
  ])('of an angle of %d/%d is %s', (num, den, text) => {
    expect(angleText(piFraction(num, den))).toBe(text);
  });

  test('of an angle is read as the same angle', () => {
    for (const den of ORDERS) {
      for (const num of [1, den + 1, 2 * den - 1]) {
        const angle = piFraction(num, den);
        const { exact } = read(angleText(angle));
        expect(exact && asAngle(exact)).toEqual(angle);
        expect(exact && asFraction(exact)).not.toBeNull();
      }
    }
  });
});
