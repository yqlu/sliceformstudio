import type { Page } from '@playwright/test';
import { EditorPage } from './support/editorPage.ts';
import { dropFiles } from './support/files.ts';
import { expect, test } from './support/test.ts';

const nameField = (page: Page) => page.getByRole('textbox', { name: 'Name of the design' });
const isKept = (page: Page) => expect(page.getByText('Kept in this browser', { exact: true })).toBeVisible();

/** Moves the first group to the right, in px. */
async function move(editor: EditorPage, x: number): Promise<void> {
  await expect.poll(async () => (await editor.groups()).length).toBeGreaterThan(0);
  const { middle } = await editor.tile(0);
  await editor.drag(middle, { x: middle.x + x, y: middle.y });
}

test('work goes on after a reload, one click away', async ({ editor, page }) => {
  await editor.open();
  await editor.button('Squares').click();
  await expect(nameField(page)).toHaveValue('Squares');
  await move(editor, 120);
  await expect(page.getByText('Not saved')).toBeVisible();
  await isKept(page);
  await nameField(page).fill('my squares');
  await page.keyboard.press('Enter');
  // Before the next regular copy.
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Go on where you stopped' })).toBeVisible();
  const card = page.getByRole('button', { name: /^my squares just now$/ });
  await expect(card.locator('img')).toHaveAttribute('src', /^data:image\/svg/);
  await card.click();
  await expect(nameField(page)).toHaveValue('my squares');
  expect((await editor.groups()).flat()).toHaveLength(13);
  await isKept(page);
});

test('a design that nobody changed isn’t kept', async ({ editor, page }) => {
  await editor.open('girih_ii');
  await editor.canvas.focus();
  await page.keyboard.press('ArrowLeft');
  await editor.open();
  await expect(page.getByRole('heading', { name: 'Start a design' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Go on where you stopped' })).toBeHidden();
});

test('a wrong click on New costs nothing', async ({ editor, page }) => {
  await editor.open();
  await editor.button('Squares').click();
  await move(editor, 120);
  await editor.button('New').click();
  await editor.button('Start with an empty canvas').click();
  await expect(editor.notice).toContainText('“Squares” is kept. You find it under Open.');
  await page.keyboard.press('Control+o');
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /^Squares/ })
    .click();
  await expect(nameField(page)).toHaveValue('Squares');
  expect((await editor.groups()).flat()).toHaveLength(13);
});

test('neither does dropping a file', async ({ editor, page }) => {
  await editor.open('girih_ii');
  await move(editor, 120);
  await dropFiles(page, ['tests/corpus/starter/hexagons.slfm']);
  await expect(editor.notice).toContainText('“girih_ii” is kept. You find it under Open.');
  // The address asked for the other design.
  await expect(page).toHaveURL(/app\.html$/);
});

test('a link to the gallery opens the original and offers what became of it', async ({ editor, page }) => {
  await editor.open('girih_ii');
  const before = await editor.tile(0);
  await move(editor, 120);
  await page.reload();
  await expect(editor.notice).toContainText(
    'This is the original “girih_ii”. You changed it before (just now).',
  );
  expect((await editor.tile(0)).middle.x).toBeCloseTo(before.middle.x, 0);
  await editor.button('Go on with yours').click();
  await isKept(page);
  await expect(page).toHaveURL(/app\.html$/);
});

test('without a connection, what isn’t loaded yet is missing, and the rest works', async ({
  editor,
  page,
  context,
}) => {
  await editor.open('girih_ii');
  await editor.button('Edit motif').first().click();
  await editor.button('Close').click();
  // Something to say, so that messages are loaded.
  await dropFiles(page, ['README.md']);
  await expect(editor.notice).toContainText('isn’t a Sliceform Studio design');
  await context.setOffline(true);
  await editor.button('New').click();
  await expect(editor.notice).toContainText('This part of the editor couldn’t be loaded.');
  await move(editor, 120);
  await isKept(page);
  await context.setOffline(false);
  await editor.button('New').click();
  await expect(page.getByRole('dialog', { name: 'New design' })).toBeVisible();
  // The browser itself reports what it can't load.
  editor.complaints.splice(0);
});

test('kept designs can be removed, and that can be undone', async ({ editor, page }) => {
  for (const name of ['Squares', 'Hexagons']) {
    await editor.open();
    await editor.button(name).last().click();
    await move(editor, 50);
  }
  await editor.open();
  await editor.button('Open').click();
  const dialog = page.getByRole('dialog', { name: 'Open a design' });
  await expect(dialog.getByRole('listitem')).toHaveCount(2);
  await dialog.getByRole('button', { name: 'Remove “Squares”' }).click();
  await expect(dialog.getByText('Removed “Squares”')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Undo' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dialog.getByRole('button', { name: /^Squares/ })).toBeFocused();
  await dialog.getByRole('button', { name: 'Remove “Hexagons”' }).click();
  await page.reload();
  await expect(page.getByRole('button', { name: /^Squares just now/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Hexagons just now/ })).toBeHidden();
});

test.describe('in two tabs', () => {
  test('two designs are kept side by side', async ({ editor, page, context }) => {
    const other = new EditorPage(await context.newPage());
    await editor.open('girih_ii');
    await other.open('girih_ii');
    await move(editor, 60);
    await move(other, 80);
    await isKept(page);
    await isKept(other.page);
    await editor.open();
    await expect(page.getByRole('button', { name: /^girih_ii just now/ })).toHaveCount(2);
    expect(other.complaints).toEqual([]);
  });

  test('one that is open in the other tab opens as a copy', async ({ editor, page, context }) => {
    await editor.open();
    await editor.button('Squares').click();
    await move(editor, 60);
    await isKept(page);

    const other = new EditorPage(await context.newPage());
    await other.open();
    await other.page.getByRole('button', { name: /^Squares just now/ }).click();
    await expect(other.notice).toContainText(
      '“Squares” is open in another tab, so you go on with a copy here.',
    );
    await move(other, 80);
    await isKept(other.page);
    await move(editor, -80);
    await page.waitForTimeout(1800);
    await other.page.reload();
    await expect(other.page.getByRole('button', { name: /^Squares just now/ })).toHaveCount(2);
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
    await expect.poll(isFree).toBe(true);
    await page.getByRole('button', { name: /^Squares just now/ }).click();
    await move(editor, 40);
    await isKept(page);
    await editor.open();
    await expect(page.getByRole('button', { name: /^Squares just now/ })).toHaveCount(1);
  });
});

test.describe('if the browser stores nothing', () => {
  test.beforeEach(({ page }) =>
    page.addInitScript(() =>
      Object.defineProperty(window, 'localStorage', {
        get: () => {
          throw new DOMException('Access is denied for this document.', 'SecurityError');
        },
      }),
    ),
  );

  test('it says so once, and before changes would be lost it asks', async ({ editor, page }) => {
    await editor.open();
    await editor.button('Squares').click();
    await move(editor, 50);
    await expect(editor.notice).toContainText('This browser can’t keep your changes');
    await expect(page.getByText('Not saved')).toBeVisible();
    await editor.notice.getByLabel('Close message').click();
    await move(editor, 50);
    await page.waitForTimeout(1800);
    await expect(editor.notice).toHaveText('');

    await editor.button('New').click();
    await editor.button('Hexagons').click();
    await expect(editor.notice).toContainText('The changes to “Squares” aren’t saved.');
    await expect(nameField(page)).toHaveValue('Squares');
    await editor.notice.getByText('Discard changes').click();
    await expect(nameField(page)).toHaveValue('Hexagons');
  });

  test('leaving the page asks, until the design is in a file', async ({ editor, page }) => {
    await editor.open('girih_ii');
    await move(editor, 50);
    const [question] = await Promise.all([
      page.waitForEvent('dialog'),
      page.reload({ timeout: 2000 }).catch(() => null),
    ]);
    expect(question.type()).toBe('beforeunload');
    await question.dismiss();
    await expect(nameField(page)).toHaveValue('girih_ii');
    await Promise.all([page.waitForEvent('download'), page.keyboard.press('s')]);
    await page.reload();
    await expect(page.getByText('Not saved')).toBeHidden();
  });
});
