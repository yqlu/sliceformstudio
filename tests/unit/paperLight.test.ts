import { expect, test } from 'vitest';
import { groupId, stripIndex } from '../../src/core/brand.ts';
import { type Lamp, PaperLight, type Rgb } from '../../src/core/paper/paperLight.ts';
import { PaperModel, ROWS } from '../../src/core/paper/paperModel.ts';

/** From the right, seen from above. */
const LAMP: Lamp = { around: 0, up: 0.9, share: 0.45 };
const [WHITE, BLACK]: [Rgb, Rgb] = [
  [1, 1, 1],
  [0, 0, 0],
];

/** One strip that goes up on the canvas, so that its sides look to the left and to the right. */
const wall = () =>
  new PaperModel(
    [
      {
        closed: false,
        tips: { start: false, end: false },
        ref: { group: groupId('a'), strip: stripIndex(0) },
        nodes: [0, -100].map((y) => ({ x: 0, y, cut: null, jumps: false })),
      },
    ],
    0.42,
    0,
  );
/** The plain light on the left and on the right side of it. */
function sidesOf(model: PaperModel, light: PaperLight): readonly [left: number, right: number] {
  const lightAt = (column: number) => light.free[column * ROWS] ?? Number.NaN;
  const columns = [0, 1];
  const right = columns.find((column) => (model.columns.facing[2 * column] ?? 0) > 0) ?? -1;
  return [lightAt(1 - right), lightAt(right)];
}

test('the plain light is brighter where the lamp is, and beside a bright table', () => {
  const model = wall();
  const light = new PaperLight(model);
  light.glance(LAMP, WHITE);
  const [left, right] = sidesOf(model, light);
  expect(right).toBeGreaterThan(left * 1.2);
  expect(left).toBeGreaterThan(0.2);
  light.glance(LAMP, BLACK);
  expect(sidesOf(model, light)[1]).toBeLessThan(right);
  expect(light.free.every((value) => value > 0 && value <= 1.5)).toBe(true);
});

test('edges that look up are as bright as the table, wherever the lamp is', () => {
  const model = wall();
  const light = new PaperLight(model);
  light.glance({ ...LAMP, around: 2 }, WHITE);
  const { capRow, count } = model.columns;
  const upper = [...capRow].flatMap((row, cap) => (row < 0 ? [light.free[count * ROWS + cap * 4]] : []));
  expect(upper.length).toBeGreaterThan(0);
  expect(new Set(upper)).toEqual(new Set([1]));
});
