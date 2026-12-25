import { describe, expect, test } from 'vitest';
import type { HexColor } from '../../../src/core/brand.ts';
import { withRecent } from '../../../src/editor/strips/recentColors.ts';
import { type ReadCss, readColor } from '../../../src/editor/strips/typedColor.ts';
import { SWATCHES } from '../../../src/editor/tracing/swatches.ts';
import { color } from '../../support/colors.ts';

// What browsers make of a text is tested in stripsColors.spec.ts.
const css: ReadCss = (text) =>
  new Map([
    ['rgb(18, 171, 159)', '#12ab9f'],
    ['teal', '#008080'],
    ['rebeccapurple', '#663399'],
    ['rgb(1 2 3 / 0.5)', 'rgba(1, 2, 3, 0.5)'],
  ]).get(text) ?? null;

describe('a typed color', () => {
  test.each([
    ['#12AB9F', '#12AB9F'],
    ['12ab9f', '#12AB9F'],
    ['  #12ab9F ', '#12AB9F'],
    ['#1af', '#11AAFF'],
    ['rgb(18, 171, 159)', '#12AB9F'],
    ['RebeccaPurple', '#663399'],
    ['Light Blue 300', '#4FC3F7'],
    ['light  blue 300', '#4FC3F7'],
  ])('%s', (text, wanted) => {
    expect(readColor(text, css)).toBe(wanted);
  });

  test('can be the name of any swatch, which means the same as in the list', () => {
    for (const { name, color: own } of SWATCHES.flat()) expect(readColor(name, css), name).toBe(own);
    // Style sheets have another one with this name.
    expect(readColor('teal', css)).toBe('#009688');
  });

  test.each(['', '  ', 'tea', '#12ab9', '#12ab9fff', 'light blue 400', 'rgb(1 2 3 / 0.5)'])(
    '“%s” is none',
    (text) => {
      expect(readColor(text, css)).toBeNull();
    },
  );
});

describe('recent colors', () => {
  const others = ['#111111', '#222222', '#333333', '#444444', '#555555', '#666666', '#777777', '#888888'];

  test('are the last seven, newest first, each of them once', () => {
    const all = others.map(color).reduce<readonly HexColor[]>((before, one) => withRecent(before, one), []);
    expect(all).toEqual(others.toReversed().slice(0, 7));
    expect(withRecent(all, color('#444444'))).toEqual([
      '#444444',
      '#888888',
      '#777777',
      '#666666',
      '#555555',
      '#333333',
      '#222222',
    ]);
  });

  test('leave out what is among the swatches anyway', () => {
    const before = [color('#111111')];
    expect(withRecent(before, color('#F44336'))).toEqual(before);
  });
});
