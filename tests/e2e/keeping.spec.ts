import { readFileSync } from 'node:fs';
import { isKept, move, nameField } from './support/bar.ts';
import { dropFiles } from './support/files.ts';
import { expect, test } from './support/test.ts';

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
  await expect(page.getByRole('heading', { name: 'Pick up where you left off' })).toBeVisible();
  const card = page.getByRole('button', { name: /^my squares just now$/ });
  await expect(card.locator('img').filter({ visible: true })).toHaveAttribute('src', /^data:image\/svg/);
  await card.click();
  await expect(nameField(page)).toHaveValue('my squares');
  expect((await editor.groups()).flat()).toHaveLength(13);
  await isKept(page);
});

test('a copy from the last days of the beta goes on with all that was in it', async ({ editor, page }) => {
  await editor.open();
  const text = readFileSync('static/slfm_files/gallery/rampart_colored.slfm', 'utf8').replace(
    '"version": "1.0"',
    '"version": "1.0-beta"',
  );
  expect(text).toContain('1.0-beta');
  await page.evaluate((stored) => {
    const about = { name: 'my rampart', changedAt: Date.now(), isSaved: false, template: null };
    localStorage.setItem('sliceform-studio/design/older', `${JSON.stringify(about)}\n${stored}`);
  }, text);
  await page.reload();
  const card = page.getByRole('button', { name: /^my rampart/ });
  await expect(card.locator('img').filter({ visible: true })).toHaveAttribute('src', /^data:image\/svg/);
  await card.click();
  await expect(nameField(page)).toHaveValue('my rampart');
  expect((await editor.groups()).flat()).toHaveLength(72);
  await expect(editor.canvas.locator('path[class*=dasharray]').first()).toHaveAttribute('d', /^M/);
  await editor.button('Strips').click();
  await expect(page.getByText(/^97 strips/)).toBeVisible();
});

test('a design that nobody changed isn’t kept', async ({ editor, page }) => {
  await editor.open('girih_ii');
  await editor.canvas.focus();
  await page.keyboard.press('ArrowLeft');
  await editor.open();
  await expect(page.getByRole('heading', { name: 'Start your own' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Pick up where you left off' })).toBeHidden();
});

test('a wrong click on New costs nothing', async ({ editor, page }) => {
  await editor.open();
  await editor.button('Squares').click();
  await move(editor, 120);
  await editor.button('New').click();
  await editor.button('Start with an empty canvas').click();
  await expect(editor.notice).toContainText('You can find the previous “Squares” under Open.');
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
  await expect(editor.notice).toContainText('You can find the previous “Girih II” under Open.');
  // The address asked for the other design.
  await expect(page).toHaveURL(/app\.html$/);
});

test('a link to the gallery opens the original and offers what became of it', async ({ editor, page }) => {
  await editor.open('girih_ii');
  const before = await editor.tile(0);
  await move(editor, 120);
  await page.reload();
  await expect(editor.notice).toContainText(
    'This is the original “Girih II”. You changed it before (just now).',
  );
  expect((await editor.tile(0)).middle.x).toBeCloseTo(before.middle.x, 0);
  await editor.button('Go on with yours').click();
  await isKept(page);
  await expect(page).toHaveURL(/app\.html$/);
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
  await expect(dialog.getByRole('button', { name: /^Remove/ })).toHaveCount(2);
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

test('a link to the gallery also finds what got another name', async ({ editor, page }) => {
  await editor.open('girih_ii');
  await move(editor, 120);
  await nameField(page).fill('My star');
  await nameField(page).press('Enter');
  await isKept(page);
  // The second time, it was opened from the storage in between.
  for (let i = 0; i < 2; i++) {
    await editor.open('girih_ii');
    await expect(editor.notice).toContainText(
      'This is the original “Girih II”. You changed it before (just now) and called it “My star”.',
    );
    await editor.button('Go on with yours').click();
    await expect(nameField(page)).toHaveValue('My star');
    await move(editor, 20);
  }
});

test('if the storage gets full, the bar says that the last changes aren’t kept', async ({ editor, page }) => {
  await editor.open('girih_ii');
  await move(editor, 120);
  await isKept(page);
  await page.evaluate(() => {
    for (let size = 5_000_000; size >= 1; size = Math.floor(size / 2)) {
      try {
        for (let i = 0; ; i++) localStorage.setItem(`other ${size} ${i}`, 'x'.repeat(size));
      } catch {
        // Then something smaller.
      }
    }
  });
  await page.keyboard.press('d');
  await expect(editor.notice).toContainText('This browser can’t save your changes');
  await expect(page.getByRole('banner')).toContainText('Not saved');
  await page.evaluate(() => {
    for (const key of Object.keys(localStorage)) if (key.startsWith('other')) localStorage.removeItem(key);
  });
  await page.keyboard.press('d');
  await isKept(page);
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
    await expect(editor.notice).toContainText('This browser can’t save your changes');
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
    await expect(nameField(page)).toHaveValue('Girih II');
    await Promise.all([page.waitForEvent('download'), page.keyboard.press('s')]);
    await page.reload();
    await expect(page.getByText('Not saved')).toBeHidden();
  });
});
