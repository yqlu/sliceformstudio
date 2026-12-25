import type { Page } from '@playwright/test';
import { openSaved } from '../support/savedFile.ts';
import type { EditorPage } from './support/editorPage.ts';
import { downloadBy } from './support/files.ts';
import { expect, test } from './support/test.ts';

declare global {
  interface Window {
    /** What the window of the system does next: a name to save under, or null for Cancel. */
    answer: string | null;
    asked: string[];
    disk: Record<string, string>;
    isReadOnly: boolean;
  }
}

const nameField = (page: Page) => page.getByRole('textbox', { name: 'Name of the design' });

/** Puts something in the place of the system's window, which no test can use. */
const withSystemWindow = (page: Page) =>
  page.addInitScript(() => {
    Object.assign(window, { answer: null, asked: [], disk: {}, isReadOnly: false });
    Object.assign(window, {
      showSaveFilePicker: async ({ suggestedName }: { suggestedName: string }) => {
        window.asked.push(suggestedName);
        const name = window.answer;
        if (name === null) throw new DOMException('Cancelled', 'AbortError');
        return {
          name,
          createWritable: async () => {
            if (window.isReadOnly) throw new DOMException('No', 'NotAllowedError');
            let written = '';
            return {
              write: async (text: string) => {
                written += text;
              },
              close: async () => {
                window.disk[name] = written;
              },
            };
          },
        };
      },
    });
  });
const without = (page: Page) =>
  page.addInitScript(() => Reflect.deleteProperty(window, 'showSaveFilePicker'));

/** Copies the first group, so that there is something to save. */
async function change(editor: EditorPage): Promise<void> {
  const { middle } = await editor.tile(0);
  await editor.page.mouse.click(middle.x, middle.y);
  await editor.page.keyboard.press('d');
}
const tilesIn = (text: string | undefined) =>
  openSaved(text ?? '').groups.reduce((sum, { tiles }) => sum + tiles.length, 0);

test.describe('Save as with the window of the system', () => {
  test.beforeEach(({ page }) => withSystemWindow(page));

  test('saves where someone wants it, and Save then uses the same file', async ({ editor, page }) => {
    await editor.open('girih_ii');
    await change(editor);
    await page.evaluate(() => (window.answer = 'my star.slfm'));
    await editor.button('Save as').click();
    await expect(editor.notice).toContainText('Saved as “my star.slfm”.');
    await expect(nameField(page)).toHaveValue('my star');
    await expect(page.getByRole('banner')).not.toContainText(/Not saved|Kept in this browser/);
    expect(await page.evaluate(() => window.asked)).toEqual(['girih_ii.slfm']);
    expect(tilesIn(await page.evaluate(() => window.disk['my star.slfm']))).toBe(202);

    await page.keyboard.press('d');
    let downloads = 0;
    page.on('download', () => downloads++);
    await page.keyboard.press('Control+s');
    await expect.poll(async () => tilesIn(await page.evaluate(() => window.disk['my star.slfm']))).toBe(303);
    expect(downloads).toBe(0);
    expect(await page.evaluate(() => window.asked)).toHaveLength(1);
  });

  test('changes nothing if someone cancels', async ({ editor, page }) => {
    await editor.open('girih_ii');
    await change(editor);
    await page.keyboard.press('Control+Shift+S');
    await expect.poll(() => page.evaluate(() => window.asked)).toEqual(['girih_ii.slfm']);
    await expect(nameField(page)).toHaveValue('girih_ii');
    await expect(page.getByRole('banner')).toContainText(/Not saved|Kept in this browser/);
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(editor.notice).toBeHidden();
  });

  test('Save doesn’t touch that file under another name, for another design, or without permission', async ({
    editor,
    page,
  }) => {
    await editor.open('girih_ii');
    await page.evaluate(() => (window.answer = 'one.slfm'));
    await editor.button('Save as').click();
    await expect(nameField(page)).toHaveValue('one');
    const before = await page.evaluate(() => window.disk['one.slfm']);
    await change(editor);

    await page.evaluate(() => (window.isReadOnly = true));
    const refused = await downloadBy(page, () => page.keyboard.press('Control+s'));
    expect(refused.name).toBe('one.slfm');
    expect(tilesIn(refused.text)).toBe(202);
    await page.evaluate(() => (window.isReadOnly = false));

    await editor.button('Save as').click();
    await expect.poll(async () => tilesIn(await page.evaluate(() => window.disk['one.slfm']))).toBe(202);
    await expect(page.getByRole('banner')).not.toContainText(/Not saved|Kept in this browser/);
    await page.evaluate((text) => (window.disk['one.slfm'] = text ?? ''), before);
    await nameField(page).fill('two');
    await nameField(page).press('Enter');
    expect((await downloadBy(page, () => editor.button('Save').click())).name).toBe('two.slfm');

    await nameField(page).fill('one');
    await nameField(page).press('Enter');
    await editor.button('New').click();
    await editor.button('Hexagons').click();
    // The name is there while the design is still on its way.
    await expect.poll(async () => (await editor.groups()).flat().length).toBe(7);
    expect((await downloadBy(page, () => editor.button('Save').click())).name).toBe('Hexagons.slfm');
    expect(await page.evaluate(() => window.disk['one.slfm'])).toBe(before);
  });

  test('the design under the old name stays in the browser as it was', async ({ editor, page }) => {
    await editor.open('girih_ii');
    await change(editor);
    await expect(page.getByText('Kept in this browser', { exact: true })).toBeVisible();
    await page.evaluate(() => (window.answer = 'second.slfm'));
    await editor.button('Save as').click();
    await expect(nameField(page)).toHaveValue('second');
    await page.keyboard.press('d');
    await expect(page.getByText('Kept in this browser', { exact: true })).toBeVisible();
    await editor.open();
    await page.getByRole('button', { name: /^second/ }).click();
    await expect.poll(async () => (await editor.groups()).length).toBe(3);
    await editor.open();
    await page.getByRole('button', { name: /^girih_ii/ }).click();
    await expect.poll(async () => (await editor.groups()).length).toBe(2);
  });
});

test.describe('Save as in other browsers', () => {
  test.beforeEach(({ page }) => without(page));

  test('asks for a name and downloads the file', async ({ editor, page }) => {
    await editor.open('girih_ii');
    await change(editor);
    await editor.button('Save as').click();
    const dialog = page.getByRole('dialog', { name: 'Save as' });
    const name = dialog.getByRole('textbox', { name: 'Name' });
    await expect(name).toBeFocused();
    await expect(name).toHaveValue('girih_ii');
    // What someone types takes the place of the old name.
    await page.keyboard.type('new');
    await expect(name).toHaveValue('new');
    await name.fill(' ');
    await name.press('Enter');
    await expect(dialog).toContainText('Type a name for the design.');
    await name.fill('star: 2.slfm');
    const file = await downloadBy(page, () => name.press('Enter'));
    expect(file.name).toBe('star- 2.slfm');
    expect(tilesIn(file.text)).toBe(202);
    await expect(dialog).toBeHidden();
    await expect(nameField(page)).toHaveValue('star- 2');
    await expect(editor.notice).toContainText('Saved as “star- 2.slfm”.');
  });

  test('is in the menu on a phone', async ({ editor, page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await editor.open('girih_ii');
    await expect(editor.button('Save as')).toBeHidden();
    await editor.button('More options').click();
    await page.getByRole('menuitem', { name: 'Save as' }).click();
    await expect(page.getByRole('dialog', { name: 'Save as' })).toBeVisible();
  });
});
