import { expect, test } from './support/test.ts';

for (const [name, width, height] of [
  ['a phone', 390, 844],
  ['a tablet', 768, 1024],
] as const) {
  test.describe(`on ${name}`, () => {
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
      await editor.button('Edit motif').first().tap();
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

    test('the pages of the site are in the menu', async ({ editor, page }) => {
      await editor.open();
      await editor.button('More options').tap();
      await expect(page.getByRole('menuitem', { name: 'Tutorial' })).toHaveAttribute('href', 'tutorial.html');
    });
  });
}
