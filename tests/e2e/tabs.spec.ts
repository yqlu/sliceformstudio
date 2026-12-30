import type { Page } from '@playwright/test';
import { isKept, move, nameField } from './support/bar.ts';
import { EditorPage } from './support/editorPage.ts';
import { expect, test } from './support/test.ts';

/** All designs in the storage: their names, and how much each one takes. */
const stored = (page: Page) =>
  page.evaluate(() =>
    Object.entries(localStorage)
      .filter(([key]) => key.startsWith('sliceform-studio/design/'))
      .map(([key, value]) => ({
        key,
        name: String(JSON.parse(value.split('\n')[0]).name),
        size: value.length,
      })),
  );

test('two designs are kept side by side', async ({ editor, page, context }) => {
  const other = new EditorPage(await context.newPage());
  await editor.open('girih_ii');
  await other.open('girih_ii');
  await move(editor, 60);
  await move(other, 80);
  await isKept(page);
  await isKept(other.page);
  await editor.open();
  await expect(page.getByRole('button', { name: /^Girih II just now/ })).toHaveCount(1);
  await expect(page.getByRole('button', { name: /^Girih II Open in another tab/ })).toHaveCount(1);
  expect(other.complaints).toEqual([]);
});

test('one that is open in the other tab opens as a copy', async ({ editor, page, context }) => {
  await editor.open();
  await editor.button('Squares').click();
  await move(editor, 60);
  await isKept(page);

  const other = new EditorPage(await context.newPage());
  await other.open();
  // As long as it is open there, it can't be removed here.
  const card = other.page.getByRole('button', { name: /^Squares Open in another tab/ });
  await expect(card).toBeVisible();
  await expect(other.button('Remove “Squares”')).toBeHidden();
  await card.click();
  await expect(other.notice).toContainText(
    '“Squares” is open in another tab, so this is operating on a copy.',
  );
  await move(other, 80);
  await isKept(other.page);
  await move(editor, -80);
  await page.waitForTimeout(1800);
  await other.page.reload();
  await expect(other.page.getByRole('button', { name: /^Squares (just now|Open)/ })).toHaveCount(2);
  expect(other.complaints).toEqual([]);
});

test('once the other tab is closed, it goes on with the same one', async ({ editor, page, context }) => {
  const other = new EditorPage(await context.newPage());
  await other.open();
  await other.button('Squares').click();
  await move(other, 80);
  await isKept(other.page);
  await other.page.close();
  await editor.open();
  // A busy computer can take a while to close it.
  const isFree = () => page.evaluate(async () => (await navigator.locks.query()).held?.length === 0);
  await expect.poll(isFree, { timeout: 20_000 }).toBe(true);
  await editor.open();
  await page.getByRole('button', { name: /^Squares just now/ }).click();
  await move(editor, 40);
  await isKept(page);
  await editor.open();
  await expect(page.getByRole('button', { name: /^Squares just now/ })).toHaveCount(1);
});

test('a design that is open in a tab outlasts all that others change', async ({ editor, page, context }) => {
  await editor.open('girih_ii');
  await move(editor, 60);
  await isKept(page);

  const other = new EditorPage(await context.newPage());
  await other.open();
  await other.page.evaluate(() => {
    for (let i = 0; i < 12; i++) {
      const about = { name: `later ${i}`, changedAt: Date.now() + i, isSaved: false };
      localStorage.setItem(`sliceform-studio/design/later${i}`, `${JSON.stringify(about)}\n{}`);
    }
  });
  await other.button('Squares').click();
  await move(other, 60);
  await isKept(other.page);
  // Those that no tab has open make room.
  await expect.poll(async () => (await stored(page)).map(({ name }) => name)).not.toContain('later 0');
  const names = (await stored(page)).map(({ name }) => name);
  expect(names).toHaveLength(13);
  expect(names).toEqual(expect.arrayContaining(['Girih II', 'Squares', 'later 11']));
  await page.reload();
  await expect(editor.notice).toContainText('You changed it before (just now)');
});

test('removing a design that another tab has opened since costs nothing, and neither does Undo', async ({
  editor,
  page,
  context,
}) => {
  await editor.open();
  await editor.button('Squares').click();
  await move(editor, 60);
  await isKept(page);
  await editor.open();

  // Its list doesn't know what happens in the first tab from now on.
  const other = new EditorPage(await context.newPage());
  await other.open();
  await expect(other.button('Remove “Squares”')).toBeVisible();
  await page
    .getByRole('button', { name: /^Squares/ })
    .first()
    .click();
  await expect(nameField(page)).toHaveValue('Squares');
  await expect.poll(async () => (await editor.groups()).length).toBe(1);
  await page.keyboard.press('g');
  await page.keyboard.press('d');

  await other.button('Remove “Squares”').click();
  await expect(other.page.getByText('Removed “Squares”')).toBeVisible();
  await expect.poll(async () => (await stored(other.page)).map(({ name }) => name)).toEqual(['Squares']);
  await isKept(page);
  const [before] = await stored(other.page);
  await page.keyboard.press('d');
  await expect.poll(async () => (await stored(other.page))[0]?.size).toBeGreaterThan(before?.size ?? 0);
  const newest = await stored(other.page);
  await other.page.getByRole('main').getByRole('button', { name: 'Undo' }).click();
  await expect(other.button('Remove “Squares”')).toBeVisible();
  expect(await stored(other.page)).toEqual(newest);
});

test('a design that someone leaves right after a change is free for other tabs', async ({ editor, page }) => {
  await editor.open('girih_ii');
  await move(editor, 60);
  await editor.button('New').click();
  await editor.button('Start with an empty canvas').click();
  await expect(nameField(page)).toHaveValue('untitled');
  expect(await stored(page)).toHaveLength(1);
  const locks = () =>
    page.evaluate(async () => {
      const { held = [], pending = [] } = await navigator.locks.query();
      return held.length + pending.length;
    });
  await expect.poll(locks).toBe(0);
});
