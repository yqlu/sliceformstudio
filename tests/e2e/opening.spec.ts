import { openDesign } from '../../src/core/file/openDesign.ts';
import { saveDesign } from '../../src/core/file/saveDesign.ts';
import { idSource } from '../support/compare.ts';
import { galleryText, largeStrata } from '../support/largeDesign.ts';
import { expect, test } from './support/test.ts';

test('a design from the gallery opens with all of it in view, in the middle', async ({ editor, page }) => {
  await editor.open('girih_ii');
  const opened = openDesign(galleryText('girih_ii'), idSource());
  const wanted = opened.ok ? opened.value.groups.map(({ tiles }) => tiles.length) : [];
  expect((await editor.groups()).map((tiles) => tiles.length)).toEqual(wanted);
  const [bounds, canvas] = [await editor.bounds(), await editor.canvasBox()];
  expect(bounds.middle.x).toBeCloseTo(canvas.middle.x, 0);
  expect(bounds.middle.y).toBeCloseTo(canvas.middle.y, 0);
  expect(bounds.top).toBeGreaterThan(canvas.y);
  expect(bounds.bottom).toBeLessThan(canvas.y + canvas.height);
  // As large as it can be, too.
  expect(bounds.bottom - bounds.top).toBeGreaterThan(canvas.height * 0.85);
  await expect(page.getByText('girih_ii')).toBeVisible();
  await expect(editor.palette.getByRole('listitem')).toHaveCount(opened.ok ? opened.value.palette.length : 0);
});

test('strands and edges have their own colors', async ({ editor }) => {
  await editor.open('girih_ii');
  const colors = await editor.canvas
    .locator('[data-group] > g')
    .evaluateAll((parts) => parts.map((part) => getComputedStyle(part).stroke));
  expect(new Set(colors).size).toBe(4);
});

test('nobody is asked to start a design while one is on its way', async ({ editor, page }) => {
  await page.addInitScript(() => {
    const texts: string[] = [];
    Object.assign(window, { texts });
    new MutationObserver(() => texts.push(document.body?.textContent ?? '')).observe(document, {
      childList: true,
      subtree: true,
    });
  });
  await page.route('**/girih_ii.slfm', async (route) => {
    await expect(page.getByRole('status')).toHaveText('Opening “girih_ii”');
    await route.continue();
  });
  await editor.open('girih_ii');
  expect(await editor.groups()).toHaveLength(1);
  const texts: readonly string[] = await page.evaluate(() => Reflect.get(window, 'texts'));
  expect(texts.filter((text) => text.includes('Start a design'))).toEqual([]);
});

test('without a design there is a first step', async ({ editor, page }) => {
  await editor.open();
  await expect(page).toHaveTitle('Editor – Sliceform Studio');
  await expect(page.getByRole('heading', { name: 'Start a design' })).toBeVisible();
  await editor.button('Add a tile').click();
  await page.getByRole('dialog', { name: 'Add tile' }).getByRole('button', { name: 'Add tile' }).click();
  await expect(editor.palette.getByRole('button', { name: 'Hexagon, No motif' })).toBeVisible();
  await expect(page.getByText('Drag a tile from the palette onto the canvas.')).toBeVisible();
});

test.describe('says what is wrong', () => {
  for (const [name, message] of [
    ['no_such_design', 'There is no design called “no_such_design” in the gallery.'],
    ['../starter/girih', 'There is no design called “../starter/girih” in the gallery.'],
  ] as const) {
    test(`with ${name}`, async ({ editor, page }) => {
      await editor.open(name);
      await expect(editor.notice).toContainText(message);
      await expect(page.getByRole('heading', { name: 'Start a design' })).toBeVisible();
      await editor.notice.getByLabel('Close message').click();
      await expect(editor.notice).not.toContainText(message);
      // The browser itself reports a missing file.
      editor.complaints.splice(0);
    });
  }

  test('with a broken file', async ({ editor }) => {
    await editor.openText('{"version": 0.3}', 'broken');
    await expect(editor.notice).toContainText('“broken” is damaged and can’t be opened.');
  });
});

for (const [screen, width, height] of [
  ['large', 1440, 900],
  ['small', 390, 844],
] as const) {
  test(`nothing jumps while the editor loads on a ${screen} screen`, async ({ editor, page }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript(() => {
      const shifts: number[] = [];
      Object.assign(window, { shifts });
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) if ('value' in entry) shifts.push(Number(entry.value));
      }).observe({ type: 'layout-shift', buffered: true });
    });
    await editor.open('girih_ii');
    const shifts: readonly number[] = await page.evaluate(() => Reflect.get(window, 'shifts'));
    // 0.1 is what counts as good. The zoom going from 100% to 87% is 0.00002, because its text is centered.
    expect(shifts.reduce((sum, shift) => sum + shift, 0)).toBeLessThan(0.0005);
  });
}

test('a design with 1,160 tiles opens', async ({ editor, page }) => {
  await editor.openText(saveDesign(largeStrata()));
  expect((await editor.groups()).map((tiles) => tiles.length)).toEqual([1160]);
  await expect(page.getByText('1160 tiles in 1 group')).toBeAttached();
});
