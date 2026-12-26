import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { describe, expect, test } from 'vitest';
import { allTiles, DesignIndex } from '../../src/core/model/designIndex.ts';
import { CANVAS_COLORS } from '../../src/editor/files/canvasPicture.ts';
import { stripViewOf } from '../../src/editor/tracing/stripView.ts';
import { UNPAINTED } from '../../src/editor/tracing/swatches.ts';
import { designIn } from '../../src/site/designFile.ts';
import { DESIGNS } from '../../src/site/gallery/designs.ts';
import { draw, fileOf } from '../../src/site/gallery/drawings.ts';

const withDiagrams = DESIGNS.filter(({ diagrams }) => diagrams !== false);
const count = (text: string, part: string) => text.split(part).length - 1;
const named = (id: string) => {
  const design = DESIGNS.find((other) => other.id === id);
  if (!design) throw new Error(`There is no ${id}`);
  return design;
};

test('names are different, and a design without diagrams has no file for the app', () => {
  expect(new Set(DESIGNS.map(({ id }) => id)).size).toBe(DESIGNS.length);
  const without = DESIGNS.filter(({ diagrams }) => diagrams === false);
  for (const { id } of without) expect(existsSync(`static/slfm_files/gallery/${id}.slfm`), id).toBe(false);
});

test('the file with colors is the one that people see and open', () => {
  const files = readdirSync('static/slfm_files/gallery');
  for (const design of withDiagrams) {
    const isColored = files.includes(`${design.id}_colored.slfm`);
    expect(fileOf(design)).toBe(isColored ? `${design.id}_colored` : design.id);
  }
  expect(fileOf(named('festival'))).toBe('festival_colored');
  expect(fileOf(named('medallion'))).toBe('medallion');
});

describe('the drawings of', () => {
  test.each(withDiagrams)(
    '$title show all tiles, all strips and their colors, and are small',
    async (design) => {
      const content = await designIn(`gallery/${fileOf(design)}`);
      const [tiles, strips] = [await draw(design, 'tiles'), await draw(design, 'strips')];
      for (const picture of [tiles, strips]) {
        expect(picture).not.toMatch(/NaN|undefined|Infinity|null/);
        expect(gzipSync(picture).length).toBeLessThan(40_000);
      }
      expect(count(tiles, '<use ')).toBe(allTiles(new DesignIndex(content)).length);
      const view = stripViewOf(content);
      expect(count(strips, '<path ')).toBe(view.strips.length);
      for (const { color, strips: own } of view.colors)
        expect(count(strips, `fill="${color ?? UNPAINTED}"`)).toBe(own.length);
    },
  );

  test('tiles have joined edges in green, and the line around a crop', async () => {
    const [cropped, whole] = [await draw(named('festival'), 'tiles'), await draw(named('royalty'), 'tiles')];
    for (const picture of [cropped, whole])
      expect(picture).toMatch(new RegExp(`stroke="${CANVAS_COLORS['edge-joined']}" [^>]*d="M`));
    expect(cropped).toContain('clip-path="url(#c0)"');
    expect(cropped).toContain('stroke-dasharray');
    expect(whole).not.toMatch(/clip-path|stroke-dasharray/);
  });

  test('tiles have the colors of the canvas', () => {
    const css = readFileSync('src/editor/theme.css', 'utf8');
    for (const [name, color] of Object.entries(CANVAS_COLORS))
      expect(css).toContain(`--color-${name}: ${color};`);
  });

  test('a long band show only its middle', async () => {
    for (const drawing of ['tiles', 'strips'] as const) {
      const viewBox = /viewBox="([^"]+)"/.exec(await draw(named('rampart'), drawing))?.[1];
      const [, , width, height] = (viewBox ?? '').split(' ').map(Number);
      expect(width).toBeCloseTo(height ?? 0, 0);
    }
  });
});
