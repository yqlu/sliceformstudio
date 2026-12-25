import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { STARTER_CATEGORIES, starterUrl } from '../../../src/editor/files/starters.ts';
import { tileName } from '../../../src/editor/text/names.ts';
import { openSaved } from '../../support/savedFile.ts';

/** How many tiles are on the canvas, and which ones are in the palette. */
const WANTED: Readonly<Record<string, readonly [number, string]>> = {
  Hexagons: [7, 'Hexagon'],
  Squares: [13, 'Square'],
  'Hexagons, squares and triangles': [25, 'Triangle, Square, Hexagon'],
  'Octagons and squares': [13, 'Square, Octagon'],
  'Dodecagons and triangles': [13, 'Triangle, Dodecagon'],
  'Dodecagons, hexagons and squares': [31, 'Square, Hexagon, Dodecagon'],
  Decagons: [11, 'Decagon, 6-sided tile'],
  Dodecagons: [13, 'Dodecagon, 8-sided tile'],
  'Octagons and dodecagons': [13, 'Octagon, Dodecagon, 6-sided tile'],
  'Nonagons and dodecagons': [13, 'Nonagon, Dodecagon, 6-sided tile'],
  '16-gons and octagons': [25, '16-gon, Octagon, 8-sided tile'],
  '18-gons': [19, '18-gon, 6-sided tile'],
  'Pentagons and heptagons': [15, 'Heptagon, 5-sided tile'],
  'Altair tiling': [61, 'Octagon, Hexagon, 5-sided tile, 7-sided tile, Square'],
  'Pentagons and rhombuses': [41, 'Pentagon, 4-sided tile'],
  'Penrose rhombuses': [35, '4-sided tile, 4-sided tile'],
  'Penrose kites and darts': [65, '4-sided tile, 4-sided tile'],
  'Sevenfold rhombuses': [56, '4-sided tile, 4-sided tile, 4-sided tile'],
  'Girih tiles': [56, 'Decagon, Pentagon, 4-sided tile, 6-sided tile, 6-sided tile'],
};

test('each name to start with opens the tiling that it says', () => {
  const found = STARTER_CATEGORIES.flatMap(({ starters }) => starters).map((starter) => {
    const { groups, palette } = openSaved(readFileSync(`static/${starterUrl(starter, 'slfm')}`, 'utf8'));
    const count = groups.reduce((sum, { tiles }) => sum + tiles.length, 0);
    return [starter.name, [count, palette.map(({ shape }) => tileName(shape)).join(', ')]];
  });
  expect(found).toEqual(Object.entries(WANTED));
});
