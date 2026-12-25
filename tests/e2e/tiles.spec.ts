import type { Place } from './support/editorPage.ts';
import { expect, test } from './support/test.ts';

test('a click selects a group and a click beside it selects nothing', async ({ editor, page }) => {
  await editor.open('girih_ii');
  const { middle } = await editor.tile(0);
  const parts = editor.canvas.locator('[data-group]');
  await page.mouse.click(middle.x, middle.y);
  // The group and its highlight, and the tile under the mouse.
  await expect(parts).toHaveCount(3);
  const { x, y } = await editor.canvasBox();
  await page.mouse.click(x + 30, y + 30);
  await expect(parts).toHaveCount(1);
});

test('what the mouse is on is marked: a joined edge in red, all else in blue', async ({ editor, page }) => {
  await editor.open('girih_ii');
  const tiles = (await editor.groups())[0] ?? [];
  const isSame = (a: Place, b: Place) => Math.hypot(a.x - b.x, a.y - b.y) < 0.5;
  const uses = (edge: Place) =>
    tiles.filter(({ edges }) => edges.some((other) => isSame(other, edge))).length;
  const edges = tiles.flatMap((tile) => tile.edges);
  const mark = editor.canvas.locator('[data-group] > path, [data-group] > circle');
  const colorAt = async (place: Place | undefined, property: 'fill' | 'stroke') => {
    if (!place) throw new Error('There is no such place');
    await page.mouse.move(place.x, place.y);
    await expect(mark).toHaveCount(1);
    return mark.evaluate((shape, name) => getComputedStyle(shape)[name], property);
  };
  const red = 'rgb(217, 45, 32)';
  // Solid, or see-through.
  const blue = /^(rgb\(29, 95, 209\)|oklab\(0\.5)/;
  expect(
    await colorAt(
      edges.find((edge) => uses(edge) === 2),
      'stroke',
    ),
  ).toBe(red);
  expect(
    await colorAt(
      edges.find((edge) => uses(edge) === 1),
      'stroke',
    ),
  ).toMatch(blue);
  expect(await colorAt(tiles[0]?.vertices[0], 'fill')).toMatch(blue);
  expect(await colorAt(tiles[0]?.middle, 'fill')).toMatch(blue);
  const { x, y } = await editor.canvasBox();
  await page.mouse.move(x + 30, y + 30);
  await expect(mark).toHaveCount(0);
});

test('dragging a tile moves its group, in one step', async ({ editor }) => {
  await editor.open('girih_ii');
  const before = await editor.tile(0, 5);
  await editor.drag(before.middle, { x: before.middle.x + 90, y: before.middle.y - 40 });
  const after = await editor.tile(0, 5);
  expect(after.middle.x - before.middle.x).toBeCloseTo(90, 0);
  expect(after.middle.y - before.middle.y).toBeCloseTo(-40, 0);
  await editor.button('Undo').click();
  await expect(editor.button('Undo')).toBeDisabled();
  expect((await editor.tile(0, 5)).middle).toEqual(before.middle);
});

test('Escape puts a group back that is being dragged', async ({ editor, page }) => {
  await editor.open('girih_ii');
  const before = await editor.tile(0);
  const to = { x: before.middle.x + 90, y: before.middle.y };
  await editor.drag(before.middle, to, {
    meanwhile: async () => {
      expect((await editor.tile(0)).middle.x).toBeCloseTo(to.x, 0);
      await page.keyboard.press('Escape');
    },
  });
  expect((await editor.tile(0)).middle).toEqual(before.middle);
  await expect(editor.button('Undo')).toBeDisabled();
});
