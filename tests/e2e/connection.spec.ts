import { corpusText } from '../support/recordings.ts';
import { isKept, move, nameField } from './support/bar.ts';
import { downloadBy } from './support/files.ts';
import { arrivalOf, leaveOut } from './support/scripts.ts';
import { expect, test } from './support/test.ts';

test.beforeEach(({ editor }) => {
  editor.mayMissFiles = true;
});

test('the page itself asks for everything that the editor needs at first', async ({
  editor,
  page,
  request,
}) => {
  const html = await (await request.get('app.html')).text();
  const named = new Set([...html.matchAll(/\/_astro\/[^"]+\.js/g)].map(([path]) => path));
  await page.route('**/_astro/*.js', (route) =>
    named.has(new URL(route.request().url()).pathname) ? route.continue() : route.abort(),
  );
  await page.goto('app.html');
  await expect(editor.button('New')).toBeVisible();
  await expect(editor.button('Add tile')).toBeVisible();
  // What isn't needed at first would only be in the way.
  expect([...named].join(' ')).not.toMatch(/openCurrent|openDesign|toast|LoadedMenu|Dialog|MotifPanel/);
});

test('a design from the gallery doesn’t wait for the code for old files', async ({ editor, page }) => {
  const bringBack = await leaveOut(page, 'openDesign');
  await editor.open('girih_ii');
  expect((await editor.groups()).flat()).toHaveLength(101);
  await editor.openText(corpusText('starter/hexagons'), 'old');
  await expect(editor.notice).toContainText('“old” couldn’t be loaded. Check your connection');
  await bringBack();
  await editor.open('old');
  expect((await editor.groups()).flat()).toHaveLength(7);
});

test('once the page is quiet, all of the editor works without a connection', async ({
  editor,
  page,
  context,
}) => {
  const allIsThere = arrivalOf(
    page,
    ...['toast', 'writeDesign', 'openDesign', 'LoadedMenu', 'MotifPanel'],
    ...['NewDesignDialog', 'OpenDesignDialog', 'SaveAsDialog', 'NewTileDialog'],
  );
  await editor.open('girih_ii');
  await allIsThere();
  await context.setOffline(true);
  for (const [button, title] of [
    ['New', 'New design'],
    ['Open', 'Open a design'],
    ['Add tile', 'Add tile'],
  ] as const) {
    await editor.button(button).click();
    await expect(page.getByRole('dialog', { name: title })).toBeVisible();
    await page.keyboard.press('Escape');
  }
  await editor.button('More options').click();
  await expect(page.getByRole('menuitem', { name: 'Clear the canvas' })).toBeVisible();
  await page.keyboard.press('Escape');
  await editor.pencil(0).click();
  await expect(page.getByRole('region', { name: 'Decagon' })).toBeVisible();
  const { name } = await downloadBy(page, () => page.keyboard.press('Control+s'));
  expect(name).toBe('girih_ii.slfm');
  await expect(editor.notice).toContainText('Saved as “girih_ii.slfm”.');

  const choosing = page.waitForEvent('filechooser');
  await editor.button('Open').click();
  await editor.button('Choose a file').click();
  await (await choosing).setFiles('tests/corpus/starter/hexagons.slfm');
  await expect(nameField(page)).toHaveValue('hexagons');
});

test('what can’t be loaded is missing, the rest works, and the next click tries again', async ({
  editor,
  page,
}) => {
  const bringBack = await leaveOut(page, 'NewDesignDialog', 'LoadedMenu');
  await editor.open('girih_ii');
  for (const name of ['New', 'More options']) {
    await editor.button(name).click();
    await expect(editor.notice).toContainText('This part of the editor couldn’t be loaded.');
    await editor.notice.getByLabel('Close message').click();
    await expect(editor.notice).not.toContainText('This part');
  }
  await move(editor, 120);
  await isKept(page);
  await bringBack();
  await editor.button('New').click();
  await expect(page.getByRole('dialog', { name: 'New design' })).toBeVisible();
  await page.keyboard.press('Escape');
  await editor.button('More options').click();
  await expect(page.getByRole('menuitem', { name: 'Clear the canvas' })).toBeVisible();
  await page.keyboard.press('Escape');
  await editor.button('More ways to save').click();
  await expect(page.getByRole('menuitem')).toHaveText([/^Save as/]);
});

test.describe('if the messages themselves are missing', () => {
  test('they appear all the same, and Save says that it did nothing', async ({ editor, page }) => {
    const bringBack = await leaveOut(page, 'toast', 'writeDesign');
    await editor.open('girih_ii');
    await page.keyboard.press('Control+s');
    const message = page.getByRole('alert');
    await expect(message).toHaveText(
      '“girih_ii” isn’t saved, because part of the editor couldn’t be loaded. Check your connection and save again.',
    );
    await message.getByLabel('Close message').click();
    await expect(message).toBeHidden();
    // The same words again.
    await page.keyboard.press('Control+s');
    await expect(message).toContainText('“girih_ii” isn’t saved');

    await bringBack();
    await downloadBy(page, () => page.keyboard.press('Control+s'));
    await expect(editor.notice).toContainText('Saved as “girih_ii.slfm”.');
    await expect(message).toBeHidden();
  });

  test('an offer can still be taken', async ({ editor, page }) => {
    await editor.open('girih_ii');
    await move(editor, 120);
    await isKept(page);
    await leaveOut(page, 'toast');
    await editor.open('girih_ii');
    const message = page.getByRole('alert');
    await expect(message).toContainText('This is the original “girih_ii”.');
    await message.getByRole('button', { name: 'Go on with yours' }).click();
    await isKept(page);
    await expect(message).toBeHidden();
    await expect(nameField(page)).toHaveValue('girih_ii');
  });
});
