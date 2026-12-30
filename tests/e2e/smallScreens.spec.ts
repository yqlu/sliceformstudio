import type { Locator } from '@playwright/test';
import { MotifPanel } from './support/motifPanel.ts';
import { colorsOf, openStrips } from './support/strips.ts';
import { expect, test } from './support/test.ts';

for (const [name, width, height] of [
  ['a phone', 390, 844],
  ['a tablet', 768, 1024],
] as const) {
  test.describe(`on ${name}`, () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'Only Chromium can pretend to be a phone');
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

    test('everything fits', async ({ editor, page }) => {
      await editor.open('girih_ii');
      const isPhone = width < 768;
      const [palette, canvas] = [await editor.palette.boundingBox(), await editor.canvasBox()];
      if (!palette) throw new Error('There is no palette');
      if (isPhone) expect(palette.y).toBeGreaterThanOrEqual(canvas.y + canvas.height);
      else expect(palette.x + palette.width).toBeLessThanOrEqual(canvas.x);
      expect(canvas.width * canvas.height).toBeGreaterThan(width * height * 0.6);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      for (const button of await page.getByRole('banner').getByRole('button').all()) {
        const box = await button.boundingBox();
        expect(box?.height).toBeGreaterThanOrEqual(44);
        expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(width);
      }
    });

    test('the panel leaves part of the canvas in view', async ({ editor, page }) => {
      await editor.open('girih_ii');
      await editor.pencil(0).tap();
      const panel = page.getByRole('region', { name: 'Decagon' });
      await expect(panel).toBeInViewport({ ratio: 1 });
      const { x, y } = await editor.canvasBox();
      const isCanvas = await page.evaluate(
        ([left, up]) => {
          const element = document.elementFromPoint(left ?? 0, up ?? 0);
          return Boolean(element?.closest('[aria-label="Canvas"]'));
        },
        [x + 20, y + 20],
      );
      expect(isCanvas).toBe(true);
    });

    test('the pencil of a tile is beside the name of its motif', async ({ editor }) => {
      await editor.open('girih_ii');
      const panel = new MotifPanel(editor);
      await panel.open(0);
      await panel.motif('Extended rosette').click();
      await panel.apply.click();
      const right = await editor.palette.getByText('Extended rosette').evaluate((name) => {
        const text = document.createRange();
        text.selectNodeContents(name);
        return text.getBoundingClientRect().right;
      });
      expect(right).toBeLessThanOrEqual((await editor.pencil(0).boundingBox())?.x ?? 0);
    });

    test('the pages of the site are in the menu', async ({ editor, page }) => {
      await editor.open();
      await editor.button('More options').tap();
      await expect(page.getByRole('menuitem', { name: 'Tutorial' })).toHaveAttribute('href', 'tutorial.html');
    });
  });
}

test.describe('settings on a phone', () => {
  test.use({ viewport: { width: 375, height: 667 } });

  const boxOf = async (part: Locator) => {
    const box = await part.boundingBox();
    if (!box) throw new Error('It isn’t on the screen');
    return { ...box, right: box.x + box.width, middle: box.y + box.height / 2 };
  };

  test('a slider is between its label and its field', async ({ editor }) => {
    await openStrips(editor, 'festival_colored');
    const column = colorsOf(editor);
    for (const name of ['Strip width', 'Extension']) {
      const field = await boxOf(column.getByRole('textbox', { name }));
      const label = await boxOf(column.getByText(name, { exact: true }));
      const track = await boxOf(column.getByRole('slider', { name }).locator('xpath=../..'));
      expect(label.right).toBeLessThan(track.x);
      expect(track.right).toBeLessThan(field.x);
      for (const { middle } of [label, track]) expect(Math.abs(middle - field.middle)).toBeLessThan(1.5);
    }
  });

  test('only what is special about a value is explained', async ({ editor }) => {
    await openStrips(editor, 'festival_colored');
    const column = colorsOf(editor);
    await expect(column.getByText('Only affects the image')).toBeHidden();
    await expect(column.getByText('of paper at each open end')).toBeHidden();
    const field = column.getByRole('textbox', { name: 'Extension' });
    await field.fill('0');
    await field.press('Enter');
    await expect(column.getByText('The last slits are at the very end of the paper')).toBeVisible();
  });

  test('both sliders of a motif are in view at once', async ({ editor }) => {
    await editor.open('girih_ii');
    const panel = new MotifPanel(editor);
    await panel.open(0);
    for (const name of ['Angle', 'Depth']) await expect(panel.field(name)).toBeInViewport({ ratio: 1 });
  });
});
