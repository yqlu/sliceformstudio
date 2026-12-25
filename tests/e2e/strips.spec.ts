import { colorsOf, openStrips, RED, stripsOf, switchTo, UNPAINTED } from './support/strips.ts';
import { expect, test } from './support/test.ts';
import { at, far } from './support/tileParts.ts';

test('the switch shows the same design as strips, in the same place', async ({ editor, page }) => {
  await editor.open('festival_colored');
  const { middle } = await editor.bounds();
  await page.mouse.move(middle.x, middle.y);
  await page.mouse.wheel(0, -200);
  await page.waitForTimeout(300);
  const before = await editor.bounds();
  await switchTo(page, 'Strips');
  await expect(editor.canvas.locator('path[data-strip]')).toHaveCount(50);
  await expect(editor.palette).toHaveCount(0);
  await expect(colorsOf(editor)).toBeVisible();
  await switchTo(page, 'Tiles');
  expect(far((await editor.bounds()).middle, before.middle)).toBeLessThan(0.01);
  await expect(editor.palette).toBeVisible();
});

test('the address can ask for strips', async ({ editor, page }) => {
  await openStrips(editor, 'festival_colored');
  const strips = await stripsOf(editor);
  expect(strips).toHaveLength(50);
  expect(strips.filter(({ color }) => color === RED)).toHaveLength(8);
  expect(strips.filter(({ color }) => color === UNPAINTED)).toHaveLength(0);
  await expect(page.getByRole('button', { name: 'Strips', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('a click paints a strip, which it shows beforehand, and undo takes the paint off', async ({
  editor,
  page,
}) => {
  await openStrips(editor, 'festival');
  const { key, on } = at(await stripsOf(editor), 12);
  const colorNow = async () => (await stripsOf(editor)).find((strip) => strip.key === key)?.color;
  expect(await colorNow()).toBe(UNPAINTED);
  await page.mouse.move(on.x, on.y);
  await expect.poll(colorNow).toBe(RED);
  await expect(editor.canvas).toHaveAttribute('data-cursor', 'pointer');
  await expect(editor.button('Undo')).toBeDisabled();
  await page.mouse.click(on.x, on.y);
  await expect(editor.button('Undo')).toBeEnabled();
  // A click would do nothing now.
  await expect(editor.canvas).toHaveAttribute('data-cursor', 'pan');
  await page.mouse.move(on.x, on.y + 1);
  await page.mouse.move(1, 1);
  expect(await colorNow()).toBe(RED);
  await editor.button('Undo').click();
  await expect.poll(colorNow).toBe(UNPAINTED);
});

test('a drag that begins on a strip moves the view and paints nothing', async ({ editor, page }) => {
  await openStrips(editor, 'festival');
  const before = at(await stripsOf(editor), 12);
  await editor.drag(
    before.on,
    { x: before.on.x + 60, y: before.on.y + 40 },
    {
      meanwhile: async () => {
        await expect.poll(async () => (await stripsOf(editor)).map(({ color }) => color)).not.toContain(RED);
      },
    },
  );
  const after = at(await stripsOf(editor), 12);
  expect(far(after.on, { x: before.on.x + 60, y: before.on.y + 40 })).toBeLessThan(1);
  await expect(editor.button('Undo')).toBeDisabled();
  await page.mouse.move(1, 1);
  expect((await stripsOf(editor)).map(({ color }) => color)).not.toContain(RED);
});

test('undo goes to strips if it takes paint off', async ({ editor, page }) => {
  await openStrips(editor, 'festival');
  const { on } = at(await stripsOf(editor), 12);
  await page.mouse.click(on.x, on.y);
  await switchTo(page, 'Tiles');
  await expect(editor.canvas.locator('path[data-strip]')).toHaveCount(0);
  await editor.button('Undo').click();
  await expect(editor.canvas.locator('path[data-strip]')).toHaveCount(50);
});

test('without tiles or without motifs, it says what to do', async ({ editor, page }) => {
  await editor.open();
  await editor.button('Decagons').click();
  await expect.poll(async () => (await editor.groups()).length).toBe(1);
  await editor.canvas.focus();
  await page.keyboard.press('n');
  await switchTo(page, 'Strips');
  await expect(page.getByText('There are no strips yet.')).toBeVisible();
  await editor.button('Show tiles').click();
  await expect(editor.palette).toBeVisible();
});
