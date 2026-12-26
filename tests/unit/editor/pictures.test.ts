import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { EMPTY_DESIGN } from '../../../src/core/model/design.ts';
import { pictureOf } from '../../../src/editor/files/picture.ts';
import { STARTER_CATEGORIES, starterUrl } from '../../../src/editor/files/starters.ts';
import { largeStrata } from '../../support/largeDesign.ts';
import { corpusText } from '../../support/recordings.ts';
import { openSaved } from '../../support/savedFile.ts';

const starters = STARTER_CATEGORIES.flatMap((category) => category.starters);
const count = (text: string, part: string) => text.split(part).length - 1;

test('every tiling to start with is offered once, under its own name', () => {
  const files = readdirSync('static/slfm_files/starter').sort();
  expect(starters.map(({ file }) => `${file}.slfm`).sort()).toEqual(files);
  expect(new Set(starters.map(({ name }) => name)).size).toBe(files.length);
});

describe('the picture of a design', () => {
  test.each(starters)('$name has all its tiles and is small', (starter) => {
    const design = openSaved(readFileSync(`static/${starterUrl(starter, 'slfm')}`, 'utf8'));
    const picture = pictureOf(design) ?? '';
    const tiles = design.groups.flatMap((group) => group.tiles.map(({ id }) => id));
    expect(count(picture, 'href="#s')).toBe(tiles.length);
    // One closed outline for each.
    expect(count(picture, 'Z')).toBe(tiles.length);
    expect(picture.length).toBeLessThan(15_000);
    expect(picture).not.toMatch(/NaN|undefined|Infinity/);
  });

  test('shows the strands of inferred tiles, once for each kind of surroundings', () => {
    const picture = pictureOf(openSaved(corpusText('old/5star_infer_v02'))) ?? '';
    expect(count(picture, 'href="#s')).toBe(16);
    // One for the outlines, one for the other tile, and the rest for five inferred ones.
    expect(count(picture, '<path ')).toBe(7);
  });

  test('has thinner lines if there are many tiles', () => {
    // Of the edges of tiles, which come last.
    const widthIn = (picture: string | null) =>
      Number([...(picture ?? '').matchAll(/stroke-width="([\d.]+)"/g)].at(-1)?.[1]);
    expect(widthIn(pictureOf(openSaved(corpusText('starter/hexagons'))))).toBe(1);
    expect(widthIn(pictureOf(largeStrata()))).toBe(0.35);
  });

  test('is none if there is nothing on the canvas', () => {
    expect(pictureOf(EMPTY_DESIGN)).toBeNull();
  });

  test('has every color that it uses, for light and for dark mode', () => {
    const picture = pictureOf(openSaved(corpusText('starter/hexagons'))) ?? '';
    const used = [...picture.matchAll(/var\((--[\w-]+)\)/g)].map(([, name = '']) => name);
    expect(new Set(used).size).toBe(3);
    for (const name of used) expect(count(picture, `${name}:#`)).toBe(2);
  });
});
