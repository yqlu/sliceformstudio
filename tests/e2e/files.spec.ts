import { mkdir, writeFile } from 'node:fs/promises';
import { EMPTY_DESIGN } from '../../src/core/model/design.ts';
import { galleryText } from '../support/largeDesign.ts';
import { corpusText } from '../support/recordings.ts';
import { openSaved, withoutIds } from '../support/savedFile.ts';
import { nameField } from './support/bar.ts';
import { downloadBy, dropFiles } from './support/files.ts';
import { expect, test } from './support/test.ts';

const HEXAGONS = 'tests/corpus/starter/hexagons.slfm';

/** Without what a person can't see: ids and the view. */
const contentOf = (text: string) => withoutIds({ ...openSaved(text), view: EMPTY_DESIGN.view });

test.describe('opening a file', () => {
  test('from the dialog, also one of the oldest with another ending', async ({ editor, page }, info) => {
    const old = info.outputPath('star tiles.wlpr');
    await writeFile(old, corpusText('old/5star_infer_v02'));
    // The browser needs a moment before it passes this on, so it is asked long before the key press.
    const choosing = page.waitForEvent('filechooser');
    await editor.open('girih_ii');
    await editor.button('Open').click();
    await expect(editor.button('Choose a file')).toBeFocused();
    await page.keyboard.press('Enter');
    const chooser = await choosing;
    expect(await chooser.element().getAttribute('accept')).toBe('.slfm,.wlpr');
    await chooser.setFiles(old);
    await expect(nameField(page)).toHaveValue('star tiles');
    await expect(page.getByRole('dialog')).toBeHidden();
    expect((await editor.groups()).flat()).toHaveLength(16);
  });

  test('that is dropped anywhere on the page', async ({ editor, page }) => {
    await editor.open('girih_ii');
    await dropFiles(page, [HEXAGONS]);
    await expect(nameField(page)).toHaveValue('hexagons');
    await expect(page.getByText('Drop a design to open it')).toBeHidden();
    expect((await editor.groups()).flat()).toHaveLength(7);
  });

  test('that is dropped while a dialog is open', async ({ editor, page }) => {
    await editor.open();
    await editor.button('Open').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await dropFiles(page, [HEXAGONS]);
    await expect(nameField(page)).toHaveValue('hexagons');
    await expect(page.getByRole('dialog')).toBeHidden();
  });

  test.describe('says what is wrong with', () => {
    test('several files, a folder and all kinds of other files', async ({ editor, page }, info) => {
      const folder = info.outputPath('designs');
      await mkdir(folder);
      const file = async (name: string, content: string | Uint8Array) => {
        await writeFile(info.outputPath(name), content);
        return info.outputPath(name);
      };
      await editor.open('girih_ii');
      const expectAnswer = async (files: readonly string[], text: string) => {
        await dropFiles(page, files);
        await expect(editor.notice).toContainText(text);
      };
      await expectAnswer([HEXAGONS, HEXAGONS], 'Only one design can be open at a time. Drop a single file.');
      await expectAnswer([folder], '“designs” can’t be read. If it is a folder, choose a file in it.');
      await expectAnswer(
        [await file('photo.png', new Uint8Array([137, 80, 78, 71, 0, 255]))],
        '“photo.png” isn’t a Sliceform Studio design.',
      );
      await expectAnswer([await file('empty.slfm', '')], '“empty.slfm” is damaged.');
      const cut = galleryText('girih_i').slice(0, 5000);
      await expectAnswer(
        [await file('cut.slfm', cut)],
        '“cut.slfm” is damaged. Part of it may have been lost',
      );
      await expectAnswer(
        [await file('newer.slfm', '{"version": 7}')],
        '“newer.slfm” was saved by a newer version of the app. Reload this page',
      );
      await expectAnswer(
        ['tests/corpus/broken/missing_tile_definitions.slfm'],
        'the shape of one of its tiles is missing',
      );
      // Through all of this, the design is still there.
      await expect(nameField(page)).toHaveValue('girih_ii');
      expect(await editor.groups()).toHaveLength(1);
    });

    test('something that is no file', async ({ editor, page }) => {
      await editor.open('girih_ii');
      await page.evaluate(() => {
        const dataTransfer = new DataTransfer();
        dataTransfer.setData('text/uri-list', 'https://example.org');
        const canvas = document.querySelector('[data-canvas]');
        for (const type of ['dragover', 'drop']) {
          canvas?.dispatchEvent(new DragEvent(type, { dataTransfer, bubbles: true, cancelable: true }));
        }
      });
      await expect(editor.notice).toContainText('That isn’t a file. Drop a design that ends in .slfm.');
    });
  });

  test('dragging a link of the page itself is none of its business', async ({ editor, page }) => {
    await editor.open('girih_ii');
    await page.getByRole('link', { name: 'Gallery' }).dragTo(editor.canvas);
    await expect(page.getByText('Drop a design to open it')).toBeHidden();
    await expect(editor.notice).toHaveCount(0);
    await expect(page).toHaveURL(/app\.html/);
  });
});

test.describe('saving', () => {
  test('gives the design as a file under its name, with the button and with both shortcuts', async ({
    editor,
    page,
  }) => {
    await editor.open('girih_ii_colored');
    const wanted = contentOf(galleryText('girih_ii_colored'));
    for (const save of [
      () => editor.button('Save').click(),
      () => page.keyboard.press('Control+s'),
      () => page.keyboard.press('s'),
    ]) {
      const { name, text } = await downloadBy(page, save);
      expect(name).toBe('girih_ii_colored.slfm');
      expect(text).toContain('"version": 1');
      expect(contentOf(text)).toEqual(wanted);
      await expect(editor.notice).toContainText('Saved as “girih_ii_colored.slfm”.');
    }
  });

  test('gives one file, however long the key is held', async ({ editor, page }) => {
    await editor.open('girih_ii');
    const names: string[] = [];
    page.on('download', (download) => names.push(download.suggestedFilename()));
    // Every further one is a repetition.
    for (let i = 0; i < 5; i++) await page.keyboard.down('s');
    await page.keyboard.up('s');
    await expect(editor.notice).toContainText('Saved as');
    await page.waitForTimeout(300);
    expect(names).toEqual(['girih_ii.slfm']);
  });

  test('a saved file opens again as it was, with the changes', async ({ editor, page }, info) => {
    await editor.open('girih_ii');
    const { middle } = await editor.tile(0);
    await editor.drag(middle, { x: middle.x + 90, y: middle.y + 20 });
    await expect(page.getByText('Not saved')).toBeVisible();
    const { name, text } = await downloadBy(page, () => page.keyboard.press('s'));
    await expect(page.getByText(/^Not saved|^Kept in/)).toBeHidden();
    const path = info.outputPath(name);
    await writeFile(path, text);
    await dropFiles(page, [path]);
    const again = await downloadBy(page, () => page.keyboard.press('s'));
    expect(contentOf(again.text)).toEqual(contentOf(text));
  });

  test('if the file wouldn’t open again, it says so and still gives a file to look into', async ({
    editor,
    page,
  }) => {
    // Reading a file loses a tile, as if there was a mistake in the code.
    await page.addInitScript(() => {
      const parse = JSON.parse;
      JSON.parse = (text: string) => {
        const value = parse(text);
        if (value?.version === 1) value.groups[0]?.tiles.pop();
        return value;
      };
    });
    await editor.open('girih_ii');
    const { middle } = await editor.tile(0);
    await editor.drag(middle, { x: middle.x + 90, y: middle.y + 20 });
    const { name, text } = await downloadBy(page, () => editor.button('Save').click());
    expect(name).toBe('girih_ii (broken).slfm');
    expect(openSaved(text).groups[0]?.tiles).toHaveLength(101);
    await expect(editor.notice).toContainText('This design couldn’t be saved properly, so leave it open.');
    await expect(editor.notice).toContainText('“girih_ii (broken).slfm” to info@sliceformstudio.com');
    await expect(page.getByText(/^Not saved|^Kept in/)).toBeVisible();
  });
});

test.describe('the name of the design', () => {
  test('can be changed and is what the file is called', async ({ editor, page }) => {
    await editor.open('girih_ii');
    await nameField(page).fill('My star / 1st: “a”');
    await page.keyboard.press('Enter');
    await expect(nameField(page)).toHaveValue('My star - 1st- “a”');
    await expect(nameField(page)).not.toBeFocused();
    const { name } = await downloadBy(page, () => page.keyboard.press('s'));
    expect(name).toBe('My star - 1st- “a”.slfm');
  });

  test('stays if someone presses Escape or leaves nothing', async ({ editor, page }) => {
    await editor.open('girih_ii');
    await nameField(page).fill('other');
    await page.keyboard.press('Escape');
    await expect(nameField(page)).toHaveValue('girih_ii');
    await nameField(page).fill('  ');
    await nameField(page).blur();
    await expect(nameField(page)).toHaveValue('girih_ii');
  });

  test('counts at once when someone saves while typing it, and letters in it are no shortcuts', async ({
    editor,
    page,
  }) => {
    await editor.open('girih_ii');
    await nameField(page).selectText();
    await page.keyboard.type('sands');
    const { name } = await downloadBy(page, () => page.keyboard.press('Control+s'));
    expect(name).toBe('sands.slfm');
    await expect(nameField(page)).toBeFocused();
  });

  test('a file from elsewhere with a name that Windows can’t have gets one that it can', async ({
    editor,
    page,
  }) => {
    await page.route(/gallery\/what/, (route) => route.fulfill({ body: corpusText('starter/hexagons') }));
    await editor.open('what?');
    const { name } = await downloadBy(page, () => page.keyboard.press('s'));
    expect(name).toBe('what-.slfm');
  });
});

test('Ctrl+S and Ctrl+O never reach the browser, even while a dialog is open', async ({ editor, page }) => {
  await editor.open('girih_ii');
  await page.keyboard.press('Control+o');
  await expect(page.getByRole('dialog', { name: 'Open a design' })).toBeVisible();
  await page.evaluate(() => {
    window.addEventListener('keydown', (event) => {
      if (event.ctrlKey && event.key !== 'Control') {
        document.title += event.defaultPrevented ? ' stopped' : ' passed';
      }
    });
  });
  await page.keyboard.press('Control+o');
  await page.keyboard.press('Control+s');
  await expect(page).toHaveTitle(/ stopped stopped$/);
});
