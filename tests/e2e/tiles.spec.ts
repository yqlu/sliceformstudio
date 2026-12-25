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
