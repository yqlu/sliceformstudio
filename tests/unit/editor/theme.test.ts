import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { contrast } from '../../../src/editor/drawing/contrast.ts';
import { FILE_COLORS } from '../../../src/editor/drawing/fileColors.ts';
import { stripLine } from '../../../src/editor/tracing/stripLine.ts';
import { SWATCHES, UNPAINTED } from '../../../src/editor/tracing/swatches.ts';
import { MODES, themeColor } from '../../support/themeColors.ts';

type Pair = readonly [front: string, ground: string];
const GROUNDS = ['canvas', 'table', 'popup', 'hover', 'pressed', 'accent-soft'];

test('contrast is what WCAG says', () => {
  expect(contrast('#000000', '#FFFFFF')).toBeCloseTo(21);
  expect(contrast('#ffffff', '#767676')).toBeCloseTo(4.54, 2);
  expect(contrast('#1d5fd1', '#1d5fd1')).toBe(1);
});

describe.each(MODES)('in %s mode', (mode) => {
  const between = (one: string, other: string) => contrast(themeColor(one, mode), themeColor(other, mode));

  test.each([
    ...['ink', 'ink-muted'].flatMap((text) => GROUNDS.map((ground): Pair => [text, ground])),
    ['ink', 'switch-on'],
    ['ink-muted', 'switch'],
    ['accent', 'table'],
    ['danger', 'popup'],
    // Below the lengths that someone types on strips.html.
    ['danger', 'table'],
    ['on-accent', 'accent'],
    ['on-accent', 'accent-hover'],
    ['on-accent', 'danger'],
    // In a tooltip
    ['on-accent', 'ink'],
  ] satisfies Pair[])('text in %s can be read on %s', (text, ground) => {
    expect(between(text, ground)).toBeGreaterThan(4.5);
  });

  test.each([
    ['field-line', 'popup'],
    ['field-line', 'table'],
    // What has the keyboard, and what is on
    ['accent', 'canvas'],
    ['accent', 'popup'],
    ['accent', 'pressed'],
    ['accent', 'accent-soft'],
    ['danger', 'popup'],
    ['edge-free', 'canvas'],
    ['edge-free', 'tile'],
    ['edge-joined', 'canvas'],
    ['edge-joined', 'tile'],
    ['edge-free', 'tile-inferred'],
    ['edge-joined', 'tile-inferred'],
    ['edge-break', 'canvas'],
    ['conflict', 'canvas'],
    // On the canvas, in the palette and on the start page
    ['strand', 'tile'],
    ['strand', 'tile-inferred'],
    ['strand', 'table'],
    ['strand', 'canvas'],
  ])('%s can be told from %s', (line, ground) => {
    expect(between(line, ground)).toBeGreaterThan(3);
  });

  test.each(['tile', 'tile-inferred'])('the edges of a %s stand out from the strands on it', (tile) => {
    expect(between('edge-free', tile)).toBeGreaterThan(2 * between('strand', tile));
    // Its color sets it apart too.
    expect(between('edge-joined', tile)).toBeGreaterThan(1.4 * between('strand', tile));
  });

  test('strips that something isn’t about stay behind the others', () => {
    const aside = between('strip-aside', 'canvas');
    expect(aside).toBeLessThan(2.5);
    expect(aside).toBeGreaterThan(1.3);
  });

  test('drawings in files of their own have the colors of the page', () => {
    for (const [name, colors] of Object.entries(FILE_COLORS)) {
      expect(themeColor(name, mode), name).toBe(colors[MODES.indexOf(mode)]);
    }
  });

  test('a browser can color its own bars like the bar of the page', () => {
    const head = readFileSync('src/site/Appearance.astro', 'utf8');
    expect(head).toContain(`content="${themeColor('table', mode)}" media="(prefers-color-scheme: ${mode})"`);
  });
});

describe('the outline of a strip', () => {
  test.each([
    ['a color that stands out', '#F44336', 'strip-line'],
    ['no color', UNPAINTED, 'strip-line'],
    ['white', '#FFFFFF', 'strip-line'],
    ['black', '#000000', 'dark-strip-line'],
    ['the color of the dark canvas', '#14181F', 'dark-strip-line'],
    ['a dark blue', '#1A237E', 'dark-strip-line'],
  ])('with %s', (_, color, line) => {
    expect(stripLine(color)).toBe(line);
  });

  test('is only another one for dark strips in dark mode', () => {
    expect(themeColor('strip-line', 'light')).toBe('#000000');
    expect(themeColor('strip-line', 'dark')).toBe('#000000');
    expect(themeColor('dark-strip-line', 'light')).toBe('#000000');
  });

  test('or its color shows every strip on the dark canvas', () => {
    const canvas = themeColor('canvas', 'dark');
    for (const { name, color } of SWATCHES.flat()) {
      const best = Math.max(contrast(color, canvas), contrast(themeColor(stripLine(color), 'dark'), canvas));
      expect(best, name).toBeGreaterThanOrEqual(2);
    }
  });

  test('is light for few of the colors with a name', () => {
    const light = SWATCHES.flat().filter(({ color }) => stripLine(color) === 'dark-strip-line');
    expect(light.map(({ name }) => name)).toMatchInlineSnapshot(`
      [
        "Pink 900",
        "Purple 900",
        "Deep Purple 700",
        "Deep Purple 900",
        "Indigo 700",
        "Indigo 900",
        "Teal 900",
        "Brown 700",
        "Brown 900",
        "Blue Grey 900",
        "Grey 900",
      ]
    `);
  });
});
