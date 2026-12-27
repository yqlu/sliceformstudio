import type { Page } from '@playwright/test';
import { type ReadTemplate, readTemplate } from '../support/readTemplate.ts';
import { downloadBy } from './support/files.ts';
import { expect, test } from './support/test.ts';

const lengths = (page: Page) => page.getByRole('textbox', { name: 'Lengths' });
const open = (page: Page) => page.getByRole('button', { name: 'Cutting template' });
const dialogOf = (page: Page) => page.getByRole('dialog', { name: 'Cutting template: typed strips' });

const mm = (px: number): number => Number(((px / 90) * 25.4).toFixed(2));
/** Where the lines of a kind are, in mm from the start of the strips. */
const placesOf = ({ groups }: ReadTemplate, id: string) =>
  (groups.find((group) => group.id === id)?.paths ?? []).map((strip) =>
    strip.map(({ from }) => mm(from.x - 5)),
  );

test('typed lengths become a cutting template, and 1 is 1 mm', async ({ page }) => {
  await page.goto('strips.html');
  await expect(page.getByRole('heading', { name: 'Strips from typed lengths' })).toBeVisible();
  await expect(page.getByText('1 is 1 mm')).toBeVisible();
  const help = page.getByRole('link', { name: 'See an example with a drawing in the docs' });
  await expect(help).toHaveAttribute('href', 'docs.html#jsonStripGen');
  // The example that is there at first.
  await expect(
    page.getByText('2 strips. The longest is 240 mm, the shortest distance 10 mm.', { exact: true }),
  ).toBeVisible();

  await lengths(page).fill('[[[10, 20.5], [30]]]');
  await expect(page.getByText('1 strip. It is 60.5 mm, the shortest distance 10 mm.')).toBeVisible();
  await open(page).click();
  const dialog = dialogOf(page);
  await expect(dialog.getByText('The strip fits on the sheet.')).toBeVisible();
  // There is no design, and so no finished piece.
  await expect(dialog.getByRole('term')).toHaveText([
    'Strips',
    'Longest strip',
    'Shortest distance between cuts',
  ]);
  await expect(dialog.getByRole('textbox', { name: 'Scale' })).toHaveValue('1');
  const { name, text } = await downloadBy(page, () =>
    dialog.getByRole('button', { name: 'Download' }).click(),
  );
  expect(name).toBe('strips.svg');
  expect(placesOf(readTemplate(text), 'slits')).toEqual([[10]]);
  expect(placesOf(readTemplate(text), 'creases')).toEqual([[30.5]]);
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Downloaded as “strips.svg”.')).toBeVisible();
});

test('a mistake is named with its place, and there is no template until it is gone', async ({ page }) => {
  await page.goto('strips.html');
  await lengths(page).fill('[[[10, 20]], [[15, -4]]]');
  await expect(page.getByText('Strip 2, part 1: a length can’t be negative.')).toBeVisible();
  await expect(open(page)).toBeDisabled();
  await lengths(page).fill('[[[10, 20]], [[15, 4]]]');
  await expect(open(page)).toBeEnabled();
});

test('the browser remembers the text, and the sheet is kept until the page is closed', async ({ page }) => {
  await page.goto('strips.html');
  await lengths(page).fill('[[[12, 34]]]');
  await open(page).click();
  const dialog = dialogOf(page);
  await dialog.getByRole('combobox', { name: 'Sheet' }).selectOption('A4');
  await page.keyboard.press('Escape');
  await open(page).click();
  await expect(dialog.getByRole('combobox', { name: 'Sheet' })).toHaveValue('A4');
  await page.reload();
  await expect(lengths(page)).toHaveValue('[[[12, 34]]]');
});

test('a number that the sheet can’t have is corrected before anything is saved', async ({ page }) => {
  await page.goto('strips.html');
  await open(page).click();
  const dialog = dialogOf(page);
  await dialog.getByRole('textbox', { name: 'Strip height' }).fill('99');
  const download = dialog.getByRole('button', { name: 'Download' });
  await download.click();
  await expect(dialog.getByText(/Strip height can be .* press Download again/)).toBeVisible();
  await downloadBy(page, () => download.click());
});

test('the menu of the editor leads there, and what changes there is no change to a design', async ({
  editor,
  page,
}) => {
  await editor.open('girih_ii');
  await editor.button('More options').click();
  await page.getByRole('menuitem', { name: 'Strips from typed lengths' }).click();
  await lengths(page).fill('[[[1, 2]]]');
  await open(page).click();
  await dialogOf(page).getByRole('textbox', { name: 'Scale' }).fill('2');
  await expect(dialogOf(page).getByText('6 mm', { exact: true })).toBeVisible();
  // Changed designs are kept in there too.
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual(['sliceform-studio/typed-strips']);
});

test.describe('on a phone', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Only Chromium can pretend to be a phone');
  test.use({ viewport: { width: 390, height: 640 }, hasTouch: true, isMobile: true });

  test('everything can be reached', async ({ page }) => {
    await page.goto('strips.html');
    await open(page).tap();
    await dialogOf(page).getByRole('button', { name: 'Close' }).tap();
    await expect(open(page)).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  });
});
