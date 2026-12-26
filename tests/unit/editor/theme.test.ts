import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { defined } from '../../../src/core/brand.ts';

const css = readFileSync('src/editor/theme.css', 'utf8');
const [normal = '', aboutMotif = ''] = css.split('@utility about-motif');
const colorIn = (text: string, name: string): string =>
  defined(new RegExp(`--color-${name}: (#[0-9a-f]{6});`).exec(text)?.[1], `color ${name}`);
const color = (name: string): string => colorIn(normal, name);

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
])('%s can be told from %s', (line, ground) => {
  expect(contrast(color(line), color(ground))).toBeGreaterThan(3);
});

describe('the edges of tiles and the strands on them', () => {
  const onTile = (text: string, line: string) => contrast(colorIn(text, line), color('tile'));

  test('edges stand out, because the drawing is about how tiles fit together', () => {
    for (const edge of ['edge-free', 'edge-joined']) {
      expect(onTile(normal, edge)).toBeGreaterThan(2 * onTile(normal, 'strand'));
    }
    // They can still be seen well.
    expect(onTile(normal, 'strand')).toBeGreaterThan(2);
  });

  test('strands do while someone works on a motif', () => {
    for (const edge of ['edge-free', 'edge-joined']) {
      expect(onTile(aboutMotif, 'strand')).toBeGreaterThan(3 * onTile(aboutMotif, edge));
      expect(onTile(aboutMotif, edge)).toBeGreaterThan(3);
    }
  });
});
