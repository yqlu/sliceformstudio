import { existsSync, readdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { describe, expect, test } from 'vitest';
import { allTiles, DesignIndex } from '../../src/core/model/designIndex.ts';
import {
  FEATURED_DESIGNS,
  GALLERY_CATEGORIES,
  GALLERY_DESIGNS,
  galleryFile,
} from '../../src/editor/files/galleryDesigns.ts';
import { stripViewOf } from '../../src/editor/tracing/stripView.ts';
import { UNPAINTED } from '../../src/editor/tracing/swatches.ts';
import { designIn } from '../../src/site/designFile.ts';
import { CATEGORIES, DESIGNS } from '../../src/site/gallery/designs.ts';
import { draw, drawStep, fileOf, STEPS } from '../../src/site/gallery/drawings.ts';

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
  expect(fileOf(named('medallion'))).toBe('medallion_colored');
});

test('the app offers the same designs as the gallery page, under the same titles', () => {
  const wanted = CATEGORIES.map(({ title, designs }) => ({
    title,
    designs: designs.filter(({ diagrams }) => diagrams !== false).map(({ id, title }) => ({ id, title })),
  })).filter(({ designs }) => designs.length > 0);
  const offered = GALLERY_CATEGORIES.map(({ title, designs }) => ({
    title,
    designs: designs.map(({ id, title }) => ({ id, title })),
  }));
  expect(offered).toEqual(wanted);
  expect(GALLERY_DESIGNS.map(galleryFile)).toEqual(withDiagrams.map(fileOf));
  expect(FEATURED_DESIGNS).toHaveLength(4);
});

describe('the drawings of', () => {
  test.each(withDiagrams)(
    '$title show all tiles, all strips and their colors, and are small',
    async (design) => {
      const content = await designIn(`gallery/${fileOf(design)}`);
      const [tiles, strips] = [await draw(design, 'tiles', 'light'), await draw(design, 'strips', 'light')];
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
    const [cropped, whole] = [
      await draw(named('festival'), 'tiles', 'light'),
      await draw(named('royalty'), 'tiles', 'light'),
    ];
    for (const picture of [cropped, whole])
      expect(picture).toMatch(/stroke="var\(--edge-joined\)" [^>]*d="M/);
    expect(cropped).toContain('clip-path="url(#c0)"');
    expect(cropped).toContain('stroke-dasharray');
    expect(whole).not.toMatch(/clip-path|stroke-dasharray/);
  });

  test('steps of one design show the same part of it, with the line around its crop until there are strips', async () => {
    const pictures = await Promise.all(STEPS.map((step) => drawStep(named('cathedral'), step, 'light')));
    const [tiling = '', motifs = '', strips = ''] = pictures;
    const partIn = (picture: string) =>
      /viewBox="([^"]+)"/
        .exec(picture)?.[1]
        ?.split(' ')
        .map((side) => Math.round(Number(side)));
    expect(partIn(motifs)).toEqual(partIn(tiling));
    expect(partIn(strips)).toEqual(partIn(tiling));
    const content = await designIn(`gallery/${fileOf(named('cathedral'))}`);
    for (const picture of [tiling, motifs]) {
      expect(count(picture, '<use ')).toBe(allTiles(new DesignIndex(content)).length);
      expect(picture).toContain('stroke-dasharray');
    }
    const lines = (picture: string) =>
      [...picture.matchAll(/<path id="s\d+" d="([^"]*)"/g)].map(([, d]) => d);
    expect(lines(tiling).join('')).toBe('');
    expect(lines(motifs).join('')).toContain('M');
    expect(count(strips, '<path ')).toBe(stripViewOf(content).strips.length);
  });

  test('dark strips have a light line in dark mode', async () => {
    const cathedral = named('cathedral');
    for (const [light, dark] of [
      [await draw(cathedral, 'strips', 'light'), await draw(cathedral, 'strips', 'dark')],
      [await drawStep(cathedral, 'strips', 'light'), await drawStep(cathedral, 'strips', 'dark')],
    ] as const) {
      expect(dark).toContain(' stroke="#d8dee8"');
      expect(light).toBe(dark.replaceAll(' stroke="#d8dee8"', ''));
    }
  });

  test('a long band show only its middle', async () => {
    for (const drawing of ['tiles', 'strips'] as const) {
      const viewBox = /viewBox="([^"]+)"/.exec(await draw(named('rampart'), drawing, 'light'))?.[1];
      const [, , width, height] = (viewBox ?? '').split(' ').map(Number);
      expect(width).toBeCloseTo(height ?? 0, 0);
    }
  });
});
