import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { defined } from '../../../src/core/brand.ts';

const css = readFileSync('src/editor/theme.css', 'utf8');
/** The only one with that name, so that nothing can look different in some places. */
const color = (name: string): string => {
  const [found, ...others] = css.matchAll(new RegExp(`--color-${name}: (#[0-9a-f]{6});`, 'g'));
  expect(others).toEqual([]);
  return defined(found?.[1], `color ${name}`);
};

/** As WCAG defines it. */
function contrast(one: string, other: string): number {
  const luminance = (hex: string) =>
    [0.2126, 0.7152, 0.0722].reduce((sum, weight, i) => {
      const part = Number.parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16) / 255;
      return sum + weight * (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4);
    }, 0);
  const [dark = 0, light = 0] = [luminance(one), luminance(other)].sort((a, b) => a - b);
  return (light + 0.05) / (dark + 0.05);
}

const GROUNDS = ['canvas', 'table', 'popup', 'hover', 'pressed', 'accent-soft'];

test.each([
  ...['ink', 'ink-muted'].flatMap((text) => GROUNDS.map((ground) => [text, ground] as const)),
  ['danger', 'popup'] as const,
  ['on-accent', 'accent'] as const,
  ['on-accent', 'accent-hover'] as const,
  ['on-accent', 'ink'] as const,
])('text in %s can be read on %s', (text, ground) => {
  expect(contrast(color(text), color(ground))).toBeGreaterThan(4.5);
});

test.each([
  ['field-line', 'popup'],
  ['accent', 'table'],
  ['accent', 'canvas'],
  ['edge-free', 'canvas'],
  ['edge-free', 'tile'],
  ['edge-joined', 'canvas'],
  ['edge-break', 'canvas'],
  // On the canvas and in the palette.
  ['strand', 'tile'],
  ['strand', 'table'],
])('%s can be told from %s', (line, ground) => {
  expect(contrast(color(line), color(ground))).toBeGreaterThan(3);
});

test('the edges of tiles stand out from the strands on them', () => {
  const onTile = (line: string) => contrast(color(line), color('tile'));
  expect(onTile('edge-free')).toBeGreaterThan(2 * onTile('strand'));
  // Its color sets it apart too.
  expect(onTile('edge-joined')).toBeGreaterThan(1.4 * onTile('strand'));
});
