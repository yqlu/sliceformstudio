import type { Place } from './support/editorPage.ts';
import { expect, test } from './support/test.ts';
import { ACCENT, at } from './support/tileParts.ts';

test('a click selects a group and a click beside it selects nothing', async ({ editor, page }) => {
  await editor.open('girih_ii');
  const { middle } = await editor.tile(0);
  // Its tiles and its outline are drawn again in blue.
  const parts = editor.canvas.locator('[data-group] > use');
  await page.mouse.click(middle.x, middle.y);
  await expect(parts).toHaveCount(2);
  const { x, y } = await editor.canvasBox();
  await page.mouse.click(x + 30, y + 30);
  await expect(parts).toHaveCount(0);
});

test('what a press is about is marked: the group in gray, and edges and corners in color', async ({
  editor,
  page,
}) => {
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
  // Where a click would cut: that edge, and what is suggested along with it.
  const joined = edges.find((edge) => uses(edge) === 2);
  await page.mouse.move(joined?.x ?? 0, joined?.y ?? 0);
  await expect(mark).toHaveCount(2);
  for (const shape of await mark.all()) await expect(shape).toHaveCSS('stroke', red);
  expect(
    await colorAt(
      edges.find((edge) => uses(edge) === 1),
      'stroke',
    ),
  ).toMatch(blue);
  expect(await colorAt(tiles[0]?.vertices[0], 'fill')).toMatch(blue);
  // Nothing is about a single tile, so the outline of the group is the same wherever the mouse is.
  const outline = editor.canvas.locator('[data-group] > use').first();
  for (const place of [tiles[0]?.middle, tiles[50]?.middle, tiles[0]?.vertices[0]]) {
    if (!place) throw new Error('There is no such place');
    await page.mouse.move(place.x, place.y);
    await expect(outline).toHaveCSS('stroke', 'rgb(24, 33, 47)');
  }
  const { middle } = at(tiles, 50);
  await page.mouse.move(middle.x, middle.y);
  await expect(mark).toHaveCount(0);
  const { x, y } = await editor.canvasBox();
  await page.mouse.move(x + 30, y + 30);
  await expect(outline).toHaveCount(0);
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

test('a group looks the same from the press to the end of a drag, and only a click picks a tile', async ({
  editor,
  page,
}) => {
  await editor.open('girih_ii');
  const { middle } = await editor.tile(0, 50);
  const outline = editor.canvas.locator('[data-group] > use').last();
  const area = editor.canvas.locator('[data-group] > use').first();
  // A single tile that is a second time in blue.
  const own = editor.canvas.locator('[data-group] > path');
  const expectHeld = async () => {
    await expect(outline).toHaveCSS('stroke', ACCENT);
    await expect(area).toHaveCSS('fill', /oklab|rgba/);
    await expect(own).toHaveCount(0);
  };
  await page.mouse.move(middle.x, middle.y);
  await expect(outline).toHaveCSS('stroke', 'rgb(24, 33, 47)');
  await page.mouse.down();
  await expectHeld();
  await page.mouse.move(middle.x + 40, middle.y, { steps: 5 });
  await expectHeld();
  await page.mouse.up();
  await expectHeld();
  await expect(page.getByRole('group', { name: 'Selection' })).toContainText('Group of 101 tiles');

  // A click selects the tile itself too.
  await page.mouse.click(middle.x + 40, middle.y);
  await expect(own).toHaveCount(1);
  await page
    .getByRole('group', { name: 'Selection' })
    .getByRole('button', { name: /^Edit the motif/ })
    .click();
  await expect(page.locator('aside').getByRole('region').first()).toBeVisible();
  await expect(own).toHaveCount(1);
  // That stays so with the motif of another tile in the panel, because blue is what is selected.
  const edited = await page.locator('aside').getByRole('heading').first().textContent();
  const first = (await editor.pencil(0).getAttribute('aria-label')) ?? '';
  await editor.pencil(first.endsWith((edited ?? '').toLowerCase()) ? 1 : 0).click();
  await expect(page.locator('aside').getByRole('heading').first()).not.toHaveText(edited ?? '');
  await expect(own).toHaveCount(1);
});
