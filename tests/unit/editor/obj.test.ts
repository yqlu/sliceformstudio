import { expect, test } from 'vitest';
import { objFiles } from '../../../src/editor/strips/obj.ts';
import type { ShownSolid } from '../../../src/editor/tracing/shownPaper.ts';
import { readMtl, readObj } from '../../support/readObj.ts';

/** A plate that is 10 px wide, 20 px deep and 4 px high, and stands this far to the right of the origin and above the table. */
const plate = (name: string, material: ShownSolid['material'], left: number, z = 0): ShownSolid => ({
  name,
  material,
  solid: {
    corners: [
      [left, 100, z],
      [left + 10, 100, z],
      [left + 10, 120, z],
      [left, 120, z + 4],
    ],
    faces: [
      [0, 1, 2],
      [2, 3, 0],
    ],
  },
});
const RED = { name: 'Deep Red', color: [0.8, 0.06, 0.04] } as const;
const GRAY = { name: 'Gray', color: [0.7, 0.7, 0.7] } as const;

test('each piece is an object of its own, in the middle, on the table and in cm', () => {
  const { obj } = objFiles([plate('Deep Red 12', RED, 0), plate('Gray 3', GRAY, 30, 50)], 0.1, 'test.mtl');
  expect(obj).toContain('\nmtllib test.mtl\n');
  const [red, gray] = readObj(obj);
  // Programs expect y to be up, and z to come nearer: what is at the top of the design is further away.
  expect(red).toEqual({
    name: 'Deep_Red_12',
    material: 'Deep_Red',
    corners: [
      [-2, 0, 1],
      [-1, 0, 1],
      [-1, 0, -1],
      [-2, 0.4, -1],
    ],
    faces: [
      [0, 1, 2],
      [2, 3, 0],
    ],
  });
  expect(gray).toMatchObject({ name: 'Gray_3', material: 'Gray' });
  expect(gray?.corners[0]).toEqual([1, 5, 1]);
  // Corners are counted over all objects.
  expect(gray?.faces).toEqual([
    [4, 5, 6],
    [6, 7, 4],
  ]);
});

test('each color is there once, and numbers are such that any program can read them', () => {
  const small = plate('A 1', { name: 'Red', color: [1e-9, 0.123456789, 1] }, 1 / 3);
  const { obj, mtl } = objFiles([small, { ...small, name: 'A 2' }], 0.0317, 'test.mtl');
  expect([...readMtl(mtl)]).toEqual([['Red', [0, 0.12346, 1]]]);
  expect(`${obj}${mtl}`).not.toMatch(/NaN|undefined|Infinity|\de[-+]?\d|-0 /);
});

test('nothing at all is an empty file', () => {
  const { obj, mtl } = objFiles([], 1, 'test.mtl');
  expect(readObj(obj)).toEqual([]);
  expect(readMtl(mtl).size).toBe(0);
  expect(obj).not.toContain('NaN');
});
