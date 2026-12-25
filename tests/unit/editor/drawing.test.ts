import { describe, expect, test } from 'vitest';
import { defined, degrees, tileDefId } from '../../../src/core/brand.ts';
import { rotation } from '../../../src/core/geometry/space.ts';
import type { TileDef } from '../../../src/core/model/tile.ts';
import { boxAround } from '../../../src/editor/drawing/box.ts';
import { matrix, motifPath, polygonPath, segmentsPath } from '../../../src/editor/drawing/paths.ts';
import { tileName, tileNameIn, tileNames } from '../../../src/editor/text/names.ts';
import { openExact } from '../../support/compare.ts';

describe('paths', () => {
  test('a polygon is closed and a segment is not', () => {
    const [a, b, c] = [
      { x: 0, y: 0 },
      { x: 10, y: 0.12345 },
      { x: 5, y: -7 },
    ];
    expect(polygonPath([a, b, c])).toBe('M0 0L10 0.123L5 -7Z');
    expect(
      segmentsPath([
        [a, b],
        [c, a],
      ]),
    ).toBe('M0 0L10 0.123M5 -7L0 0');
  });

  test('all strands of a tile are one path', () => {
    const star: TileDef = {
      id: tileDefId('star'),
      shape: { kind: 'regular', sides: 8 },
      motif: { kind: 'star', angle: degrees(67.5), depth: 2 },
    };
    expect(motifPath(star).match(/M/g)).toHaveLength(8);
    expect(motifPath(star)).toBe(motifPath(star));
    expect(motifPath({ ...star, motif: { kind: 'none' } })).toBe('');
  });

  test('numbers that JavaScript writes with an exponent are still a matrix', () => {
    expect(matrix(rotation(Math.PI / 2))).toMatch(/^matrix\(6\.1\d*e-17,1,-1,6\.1\d*e-17,0,0\)$/);
  });
});

test('a box around nothing is null', () => {
  expect(boxAround([])).toBeNull();
  expect(boxAround([{ x: 1, y: 2 }])).toEqual({ left: 1, right: 1, top: 2, bottom: 2 });
});

test('tiles are called what people call them', () => {
  const nameOf = (sides: number) => tileName({ kind: 'regular', sides });
  expect([3, 4, 5, 6, 8, 10, 11, 12, 18].map(nameOf)).toEqual([
    'Triangle',
    'Square',
    'Pentagon',
    'Hexagon',
    'Octagon',
    'Decagon',
    '11-gon',
    'Dodecagon',
    '18-gon',
  ]);
  const names = openExact('starter/girih').palette.map(({ shape }) => tileName(shape));
  expect(names).toContain('Decagon');
  expect(
    defined(
      names.find((name) => name.includes('sided')),
      'irregular tile',
    ),
  ).toMatch(/^\d-sided tile$/);
});

test('tiles that would be called the same are numbered', () => {
  const design = openExact('starter/girih');
  expect([...tileNames(design).values()]).toEqual([
    'Decagon',
    'Pentagon',
    '4-sided tile',
    '6-sided tile 1',
    '6-sided tile 2',
  ]);
  const last = defined(design.palette.at(-1), 'tile');
  expect(tileNameIn(design, last)).toBe('6-sided tile 2');
  expect(tileNameIn({ palette: [last] }, last)).toBe('6-sided tile');
  expect(tileNameIn({ palette: [] }, last)).toBe('6-sided tile');
});
