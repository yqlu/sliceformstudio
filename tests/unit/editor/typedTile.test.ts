import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { shapeVertices } from '../../../src/core/model/shape.ts';
import { readOutline, type TypedTile } from '../../../src/core/typed/newTileDef.ts';
import { closingOf } from '../../../src/editor/palette/newTile/closing.ts';
import { decimalWithComma, outlineSoFar, readSoFar } from '../../../src/editor/palette/newTile/typedSoFar.ts';

describe('a list that someone is typing', () => {
  const values = (text: string) => readSoFar(text).entries.map(({ value }) => Number(value.toFixed(3)));
  test.each([
    ['', [], null],
    ['1', [1], null],
    ['1, 2,', [1, 2], null],
    ['1,618', [1, 618], null],
    ['[1, phi, 360/7]', [1, 1.618, 51.429], null],
    // The bracket isn't closed yet.
    ['[1, 2', [1, 2], null],
    ['1, 2, sq', [1, 2], 'sq'],
    ['1, sqrt(, 2', [1], 'sqrt('],
    ['1, 2 +', [1], '2 +'],
    ['1,, 2', [1], ''],
    ['x', [], 'x'],
    ['1; 2', [], '1; 2'],
  ])('%j', (text, entries, unclear) => {
    expect(values(text)).toEqual(entries);
    expect(readSoFar(text).unclear).toBe(unclear);
  });

  test('is quoted as it was typed', () => {
    expect(readSoFar(' [ 2phi , 90° ]').entries.map(({ text }) => text)).toEqual(['2phi', '90°']);
  });

  test('can be read at every key, whatever it is', async () => {
    const parts = fc.constantFrom(
      '1',
      '2.5',
      'phi',
      'sqrt',
      '(',
      ')',
      ',',
      ' ',
      '/',
      '*',
      '[',
      ']',
      '°',
      'é',
    );
    await fc.assert(
      fc.property(fc.array(parts, { maxLength: 12 }), fc.array(parts, { maxLength: 12 }), (a, b) => {
        const typed = { lengths: a.join(''), angles: b.join('') };
        const { entries } = readSoFar(typed.lengths);
        expect(entries.every(({ text, value }) => text !== '' && Number.isFinite(value))).toBe(true);
        const corners = outlineSoFar(typed) ?? [];
        expect(corners.every(({ x, y }) => Number.isFinite(x) && Number.isFinite(y))).toBe(true);
      }),
    );
  });

  test.each([
    ['1,618, 1, 1', '1.618'],
    ['1, 1,62', '1.62'],
    ['1, 618', null],
    ['1,1,1,1', null],
    ['1.618,1.41', null],
    ['1,15', null],
    ['2,5', null],
  ])('%j seems to have a decimal comma in %j', (text, meant) => {
    expect(decimalWithComma(text)).toBe(meant);
  });
});

describe('the outline so far', () => {
  const sidesOf = (lengths: string, angles: string) => (outlineSoFar({ lengths, angles })?.length ?? 1) - 1;
  test.each([
    ['', '', 0],
    ['1', '', 1],
    ['1, 2', '', 2],
    ['1, 2, 1', '', 3],
    ['', '90', 2],
    ['', '90, 90', 3],
    ['1, 1, 1, 1', '90', 2],
    ['1, 1, 1, 1', '90, 90, x', 3],
    ['1, 0, 1', '', 0],
    ['1, -1, 1', '', 0],
  ])('%j with angles %j has %d sides', (lengths, angles, sides) => {
    expect(sidesOf(lengths, angles)).toBe(sides);
  });

  test('grows into the finished tile', () => {
    const typed = { lengths: '2, 1, 2, 1', angles: '60, 120, 60, 120' };
    const finished = readOutline(typed);
    if (!finished.ok) throw new Error('This tile can be made');
    const open = outlineSoFar({ lengths: '2, 1, 2', angles: '60, 120' }) ?? [];
    const closed = shapeVertices(finished.value.shape);
    // The finished one has its middle at the origin.
    const [from, to] = [open[0], closed[0]];
    if (!from || !to) throw new Error('There are no corners');
    open.forEach(({ x, y }, i) => {
      expect(x - from.x).toBeCloseTo((closed[i]?.x ?? 0) - to.x, 4);
      expect(y - from.y).toBeCloseTo((closed[i]?.y ?? 0) - to.y, 4);
    });
  });
});

describe('what closes a tile', () => {
  const closing = (typed: TypedTile) => {
    const outline = readOutline(typed);
    if (!outline.ok) throw new Error('This tile can be made');
    return closingOf(typed, outline.value.shape);
  };

  test.each([
    { lengths: 'phi, 1, 1, phi', angles: '72, 144, 72, 72' },
    { lengths: '1, 1, 1, 1, 1, 1', angles: '120, 120, 120, 60, 240, 60' },
    { lengths: '3, 4, 5', angles: '90, 36.86989764584402, 53.13010235415598' },
    { lengths: '', angles: '360/7, 900/7, 360/7, 900/7' },
    { lengths: '1, 1, 1, 1, 1', angles: '' },
  ])('is nothing if $lengths and $angles fit', (typed) => {
    expect(closing(typed)).toEqual({ length: null, angles: null });
  });

  test('is the last side with its two angles if the sizes are rounded', () => {
    const { length, angles } = closing({ lengths: '1.62, 1, 1, 1.62', angles: '72, 144, 72, 72' });
    expect(length).toBeCloseTo(1.6186, 3);
    expect(angles?.[0]).toBeCloseTo(72.07, 2);
    expect(angles?.[1]).toBeCloseTo(71.93, 2);
    expect((angles?.[0] ?? 0) + (angles?.[1] ?? 0)).toBeCloseTo(144, 6);
  });
});
