import { savedText } from '../support/savedFile.ts';
import { design, place, SQUARE, TRIANGLE } from './support/designs.ts';
import { expect, test } from './support/test.ts';

// How the tools for lines and for crops begin and end. What they do has tests of its own.

const DESIGN = savedText(design([SQUARE, TRIANGLE], place(SQUARE, 0, 0), place(TRIANGLE, 200, 0)));
const TOOLS = ['Adjust lines', 'Crop'] as const;

for (const name of TOOLS) {
  test(`"${name}" takes the place of the palette, and three ways lead back`, async ({ editor, page }) => {
    await editor.openText(DESIGN);
    const column = page.getByRole('region', { name, exact: true });
    const ways = [
      () => column.getByRole('button', { name: 'Done' }).click(),
      () => page.keyboard.press('Escape'),
      () => editor.button('Tiles').click(),
    ];
    for (const leave of ways) {
      await editor.button(name).click();
      await expect(column).toBeVisible();
      await expect(editor.palette).toBeHidden();
      // The canvas still shows tiles.
      await expect(editor.button('Tiles')).toHaveAttribute('aria-pressed', 'true');
      await leave();
      await expect(editor.palette).toBeVisible();
      await expect(column).toBeHidden();
    }
  });

  test(`"${name}" moves no tiles, and every drag moves the view`, async ({ editor, page }) => {
    await editor.openText(DESIGN);
    await editor.button(name).click();
    await expect(page.getByRole('region', { name, exact: true })).toBeVisible();
    const [before, other] = [await editor.tile(0), await editor.tile(1)];
    const { x, y } = before.middle;
    await editor.drag(before.middle, { x: x + 60, y: y + 30 });
    const [after, otherAfter] = [await editor.tile(0), await editor.tile(1)];
    expect(after.middle.x - x).toBeCloseTo(60, 0);
    expect(otherAfter.middle.x - other.middle.x).toBeCloseTo(60, 0);
    await expect(editor.button('Undo')).toHaveAttribute('aria-disabled', 'true');
  });

  test(`"${name}" can be reached and left with the keyboard`, async ({ editor, page }) => {
    await editor.openText(DESIGN);
    await editor.button(name).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('region', { name, exact: true })).toBeVisible();
    await expect(editor.canvas).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(editor.palette).toBeVisible();
    await expect(editor.canvas).toBeFocused();
  });
}

test('the canvas has its width from the start, also while the column of a tool is still on its way', async ({
  editor,
  page,
}) => {
  let letThrough = () => {};
  const isLetThrough = new Promise<void>((done) => {
    letThrough = done;
  });
  await page.route(/(AdjustColumn|CropColumn|StripsColumn)\.[^/]+\.js$/, async (route) => {
    await isLetThrough;
    await route.continue();
  });
  await editor.openText(DESIGN);
  const { x, width } = await editor.canvasBox();
  for (const name of [...TOOLS, 'Strips']) {
    await editor.button(name).click();
    await expect(editor.palette).toBeHidden();
    expect(await editor.canvasBox()).toMatchObject({ x, width });
    await editor.button('Tiles').click();
  }
  await editor.button('Crop').click();
  letThrough();
  await expect(page.getByRole('region', { name: 'Crop', exact: true })).toBeVisible();
  expect(await editor.canvasBox()).toMatchObject({ x, width });
});

test('without tiles on the canvas, the tools wait and say why', async ({ editor, page }) => {
  await editor.openText(savedText(design([SQUARE])));
  const reason = page.getByText('Put tiles on the canvas first');
  for (const name of TOOLS) {
    await expect(editor.button(name)).toHaveAttribute('aria-disabled', 'true');
    await editor.button(name).hover();
    await expect(reason).toBeVisible();
    await editor.canvas.hover();
    await expect(reason).toBeHidden();
  }
});

test.describe('on a phone', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Only Chromium can pretend to be a phone');
  test.use({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });

  test('the buttons are beside the tiles, and a tool leaves room for the canvas', async ({
    editor,
    page,
  }) => {
    await editor.open('girih_ii');
    const strip = await editor.palette.boundingBox();
    for (const name of TOOLS) {
      const button = await editor.button(name).boundingBox();
      if (!button || !strip) throw new Error('Not on the screen');
      expect(button.height).toBeGreaterThanOrEqual(44);
      expect(button.y + button.height).toBeLessThanOrEqual(strip.y + strip.height);
      await editor.button(name).tap();
      const column = await page.getByRole('region', { name, exact: true }).boundingBox();
      expect(column?.height).toBeLessThanOrEqual(780 * 0.4);
      await editor.button('Done').tap();
    }
  });
});
