import { expect, test } from 'vitest';
import { readNumber } from '../../../src/editor/ui/readNumber.ts';

test.each([
  ['45', 45],
  ['45.55', 45.55],
  ['45,55', 45.55],
  ['45,', 45],
  [',5', 0.5],
  ['.5', 0.5],
  ['-0,25', -0.25],
  ['−0.25', -0.25],
  ['+3', 3],
  [' 1 200 ', 1200],
  ['45°', 45],
  ['45,5 °', 45.5],
  ['12 px', 12],
  ['4,2 mm', 4.2],
  ['297mm', 297],
  ['1.2×', 1.2],
  ['0,125', 0.125],
  ['1.125', 1.125],
  ['1234,567', 1234.567],
])('%s is %d', (text, number) => {
  expect(readNumber(text)).toBe(number);
});

test.each(['', ' ', '-', ',', 'abc', '45,55,5', '1,000.5', '1.2.3', '4e5', '1/2', '45x', 'NaN', 'Infinity'])(
  '“%s” isn’t understood',
  (text) => {
    expect(readNumber(text)).toBeNull();
  },
);

test('1,000 isn’t understood, because it can be a thousand or one', () => {
  expect(readNumber('1,000')).toBeNull();
  expect(readNumber('45,555')).toBeNull();
});
