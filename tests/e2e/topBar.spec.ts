import { isKept, move, nameField } from './support/bar.ts';
import type { EditorPage } from './support/editorPage.ts';
import { downloadBy } from './support/files.ts';
import { expect, test } from './support/test.ts';

// The rules are under "The top bar" in docs/editor.md.

/** One of the tilings to start with, and longer than nearly all names that people gave their designs. */
const LONG_NAME = 'Nonagons and dodecagons';
/** px. At each step, just before the next one, and as wide as iPads. */
const WIDTHS = [320, 390, 639, 640, 744, 768, 820, 834, 1023, 1024, 1112, 1180, 1194, 1279, 1280, 1366, 1440];

/** What somebody can click in the bar, from left to right or below it. */
const inBar = ({ page }: EditorPage): Promise<readonly string[]> =>
  page
    .getByRole('banner')
    .evaluate((bar) =>
      [...bar.querySelectorAll('button, a')]
        .filter((element) => element.checkVisibility())
        .map((element) => element.getAttribute('aria-label') ?? element.textContent.trim()),
    );

for (const [pointer, isTouch] of [
  ['a mouse', false],
  ['fingers', true],
] as const) {
  test.describe(`with ${pointer}`, () => {
    test.skip(
      ({ browserName }) => isTouch && browserName !== 'chromium',
      'Only Chromium has fingers for tests',
    );
    // `isMobile` is an error in Firefox.
    if (isTouch) test.use({ hasTouch: true, isMobile: true });

    test('the name has room, and stays where it is while changes are kept', async ({ editor, page }) => {
      await editor.open('girih_ii');
      const name = nameField(page);
      await name.fill(LONG_NAME);
      await name.press('Enter');
      const before = new Map<number, unknown>();
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 800 });
        before.set(width, await name.boundingBox());
      }
      await page.setViewportSize({ width: 1440, height: 900 });
      await move(editor, 60);
      await isKept(page);

      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 800 });
        expect(await name.boundingBox(), `the name at ${width} px`).toEqual(before.get(width));
        const isCut = await name.evaluate((field) => field.scrollWidth > field.clientWidth);
        if (width >= 640) expect(isCut, `whether it is cut off at ${width} px`).toBe(false);
        for (const shown of ['Undo', 'Redo', 'Tiles', 'Strips', 'More options']) {
          await expect(editor.button(shown), `${shown} at ${width} px`).toBeInViewport({ ratio: 1 });
        }
        const status = page.getByRole('banner').getByText(/^Saved/);
        await expect(status, `the state at ${width} px`).toBeInViewport({ ratio: 1 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      }
    });
  });
}

test('each step brings something back into the bar', async ({ editor, page }) => {
  await editor.open('girih_ii');
  const always = ['Undo', 'Redo', 'Tiles', 'Strips', 'More options'];
  const file = ['New', 'Open', 'Save', 'More ways to save'];
  for (const [width, expected] of [
    [639, ['Pages', 'File', 'Undo', 'Redo', 'More options', 'Tiles', 'Strips']],
    [640, ['Pages', 'File', ...always]],
    [1023, ['Pages', 'File', ...always]],
    [1024, ['Pages', ...file, ...always]],
    [1279, ['Pages', ...file, ...always]],
    [
      1280,
      ['Sliceform Studio', ...file, ...always.slice(0, 4), 'Gallery', 'Tutorial', 'Docs', 'More options'],
    ],
  ] as const) {
    await page.setViewportSize({ width, height: 800 });
    expect(await inBar(editor), `at ${width} px`).toEqual(expected);
  }
});

test('the logo has all pages where there are no links to them', async ({ editor, page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await editor.open('girih_ii');
  await editor.button('Pages').click();
  const items = page.getByRole('menuitem');
  await expect(items).toHaveText(['Home', 'Gallery', 'Tutorial', 'Docs']);
  const addresses = await items.evaluateAll((links) => links.map((link) => link.getAttribute('href')));
  expect(addresses).toEqual(['index.html', 'gallery.html', 'tutorial.html', 'docs.html']);
});

test('File has all that the bar has in wider windows, also for the keyboard', async ({ editor, page }) => {
  await page.setViewportSize({ width: 820, height: 1180 });
  await editor.open('girih_ii');
  const file = editor.button('File');
  await file.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menuitem')).toHaveText([/^New/, /^Open/, /^Save/, /^Save as/]);
  const { name } = await downloadBy(page, () => page.getByRole('menuitem', { name: /^Save(?! as)/ }).click());
  expect(name).toBe('girih_ii.slfm');

  for (const [item, title] of [
    [/^New/, 'New design'],
    [/^Open/, 'Open a design'],
  ] as const) {
    await file.click();
    await page.getByRole('menuitem', { name: item }).press('Enter');
    const dialog = page.getByRole('dialog', { name: title });
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(file).toBeFocused();
  }
});

test('a menu goes away with its button, as when a tablet is turned', async ({ editor, page }) => {
  await page.setViewportSize({ width: 820, height: 1180 });
  await editor.open('girih_ii');
  await editor.button('File').click();
  await expect(page.getByRole('menu')).toBeVisible();
  await page.setViewportSize({ width: 1180, height: 820 });
  await expect(editor.button('File')).toBeHidden();
  await expect(page.getByRole('menu')).toBeHidden();
  // Nothing is left that would take the next click.
  await editor.button('New').click();
  await expect(page.getByRole('dialog', { name: 'New design' })).toBeVisible();
});
