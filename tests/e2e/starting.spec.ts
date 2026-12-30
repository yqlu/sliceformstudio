import { STARTER_CATEGORIES } from '../../src/editor/files/starters.ts';
import { openSaved } from '../support/savedFile.ts';
import { move, nameField } from './support/bar.ts';
import { downloadBy } from './support/files.ts';
import { expect, TOOL_CRASH, test } from './support/test.ts';

const NAMES = STARTER_CATEGORIES.flatMap(({ starters }) => starters.map(({ name }) => name));

test('the editor starts with a choice of tilings, and one click opens one', async ({ editor, page }) => {
  await editor.open();
  await expect(page).toHaveTitle('Editor – Sliceform Studio');
  await expect(page.getByRole('heading', { name: 'Start your own' })).toBeVisible();
  for (const name of NAMES) await expect(editor.button(name)).toBeAttached();
  await editor.button('Octagons and squares').click();
  await expect(page.getByRole('heading', { name: 'Start your own' })).toBeHidden();
  await expect.poll(async () => (await editor.groups()).map((tiles) => tiles.length)).toEqual([13]);
  await expect(editor.palette.getByRole('listitem')).toHaveCount(2);
  await expect(page.getByRole('textbox', { name: 'Name of the design' })).toHaveValue('Octagons and squares');
});

test('the start page begins with finished pieces, and one click opens one as strips', async ({
  editor,
  page,
}) => {
  await editor.open();
  const titles = page
    .getByRole('region', { name: 'Canvas' })
    .locator('xpath=..')
    .getByRole('heading', { level: 2 });
  await expect(titles).toHaveText(['Explore a finished piece', 'Start your own']);
  const pieces = page.locator('section').filter({ hasText: 'Explore a finished piece' }).first();
  await expect(pieces.getByRole('listitem')).toHaveText(['Fireworks', 'Nebula', 'Undergrowth', 'Cathedral']);
  await editor.button('Show all 30').click();
  await expect(pieces.getByRole('listitem')).toHaveCount(30);
  await expect(editor.button('Show fewer')).toBeFocused();
  await editor.button('Lucky 7').click();
  await expect(nameField(page)).toHaveValue('Lucky 7');
  await expect(editor.button('Strips')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('no strips')).toHaveCount(1);
});

test('“Open” has the finished pieces too, and what was on the canvas stays in the browser', async ({
  editor,
  page,
}) => {
  await editor.open('girih_ii');
  await move(editor, 120);
  await editor.button('Open').click();
  const dialog = page.getByRole('dialog', { name: 'Open a design' });
  await dialog.getByRole('button', { name: 'Fireworks' }).click();
  await expect(dialog).toBeHidden();
  await expect(nameField(page)).toHaveValue('Fireworks');
  await expect(editor.notice).toContainText('You can find the previous “Girih II” under Open.');
  // Reloading would bring back the other one.
  await expect(page).toHaveURL(/app\.html$/);
});

test('the start page also opens a file or an empty canvas', async ({ editor, page }) => {
  const choosing = page.waitForEvent('filechooser');
  await editor.open();
  const title = page.getByRole('heading', { name: 'Start your own' });
  await editor.button('Open a file').click();
  await (await choosing).setFiles('tests/corpus/starter/hexagons.slfm');
  await expect(nameField(page)).toHaveValue('hexagons');
  expect((await editor.groups()).flat()).toHaveLength(7);

  await editor.open();
  await expect(title).toBeVisible();
  await editor.button('Empty canvas').click();
  await expect(title).toBeHidden();
  await expect(page.getByText('Add a tile, and then drag it onto the canvas.')).toBeVisible();
  await expect(nameField(page)).toHaveValue('untitled');
});

test('until the next design is there, the bar and Save are about the one on the canvas', async ({
  editor,
  page,
}) => {
  let arrive = () => {};
  const isThere = new Promise<void>((resolve) => {
    arrive = resolve;
  });
  await page.route('**/starter/hexagons.slfm', async (route) => {
    await isThere;
    await route.continue();
  });
  await editor.open('girih_ii');
  await editor.button('New').click();
  await editor.button('Hexagons').click();
  await expect(page.getByRole('status')).toHaveText('Opening “Hexagons”');
  await expect(nameField(page)).toHaveValue('Girih II');
  const { name, text } = await downloadBy(page, () => page.keyboard.press('Control+s'));
  expect(name).toBe('Girih II.slfm');
  expect(openSaved(text).groups[0]?.tiles).toHaveLength(101);
  arrive();
  await expect(nameField(page)).toHaveValue('Hexagons');
  await expect(page.getByRole('status')).toBeHidden();
  expect((await editor.groups()).flat()).toHaveLength(7);
});

test('the pictures are drawings of the designs, and only come when someone sees them', async ({
  editor,
  page,
  browserName,
}) => {
  test.skip(browserName === 'firefox', TOOL_CRASH);
  const pictures: string[] = [];
  page.on('request', (request) => {
    if (/starter\/.*\.svg$/.test(request.url())) pictures.push(request.url());
  });
  await editor.open('girih_ii');
  expect(pictures).toEqual([]);
  await editor.button('New').click();
  const dialog = page.getByRole('dialog', { name: 'New design' });
  await dialog.getByRole('button', { name: 'Girih tiles' }).scrollIntoViewIfNeeded();
  const sizes = () =>
    dialog
      .locator('img')
      .filter({ visible: true })
      .evaluateAll((images) =>
        images.map((image) => {
          if (!(image instanceof HTMLImageElement)) throw new Error('Not an image');
          return image.complete ? image.naturalWidth : 0;
        }),
      );
  await expect.poll(async () => (await sizes()).every((width) => width > 50)).toBe(true);
  expect(await sizes()).toHaveLength(19);
  // Those for dark mode don't come.
  expect(new Set(pictures).size).toBe(19);
});

test('a new design can start with nothing', async ({ editor, page }) => {
  await editor.open('girih_ii');
  await editor.button('New').click();
  await editor.button('Start with an empty canvas').click();
  await expect(page.getByRole('dialog')).toBeHidden();
  expect(await editor.groups()).toEqual([]);
  await expect(page.getByRole('textbox', { name: 'Name of the design' })).toHaveValue('untitled');
  await expect(page.getByRole('heading', { name: 'Start your own' })).toBeHidden();
  await editor.button('Add a tile').click();
  await page.getByRole('dialog', { name: 'Add tile' }).getByRole('button', { name: 'Add tile' }).click();
  await expect(page.getByText('Drag a tile from the palette onto the canvas.')).toBeVisible();
});

test('the first step can be an own tile too', async ({ editor, page }) => {
  await editor.open();
  await editor.palette.getByRole('button', { name: 'Add tile' }).click();
  await page.getByRole('dialog', { name: 'Add tile' }).getByRole('button', { name: 'Add tile' }).click();
  await expect(editor.palette.getByRole('button', { name: 'Hexagon, No motif' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Start your own' })).toBeHidden();
});

test('the last of several quick clicks counts', async ({ editor, page }) => {
  let answer = () => {};
  const later = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await page.route('**/starter/hexagons.slfm', async (route) => {
    await later;
    await route.continue();
  });
  await editor.open('girih_ii');
  await editor.button('New').click();
  await editor.button('Hexagons').click();
  await editor.button('New').click();
  await editor.button('Squares').click();
  await expect(page.getByRole('textbox', { name: 'Name of the design' })).toHaveValue('Squares');
  const hexagons = page.waitForResponse('**/starter/hexagons.slfm');
  answer();
  await (await hexagons).finished();
  await page.waitForTimeout(300);
  await expect(page.getByRole('textbox', { name: 'Name of the design' })).toHaveValue('Squares');
  expect((await editor.groups()).map((tiles) => tiles.length)).toEqual([13]);
});

test('without a connection the design at hand stays, and it says why', async ({ editor, page }) => {
  await page.route('**/starter/*.slfm', (route) => route.abort());
  await editor.open('girih_ii');
  await editor.button('New').click();
  await editor.button('Squares').click();
  await expect(editor.notice).toContainText('“Squares” couldn’t be loaded. Check your connection');
  await expect(page.getByRole('textbox', { name: 'Name of the design' })).toHaveValue('Girih II');
  expect((await editor.groups()).length).toBe(1);
  // The browser itself reports that nothing came.
  editor.complaints.splice(0);
});

test('starting works with the keyboard alone', async ({ editor, page }) => {
  await editor.open();
  await editor.button('Empty canvas').focus();
  await page.keyboard.press('Tab');
  await expect(editor.button('Hexagons')).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('textbox', { name: 'Name of the design' })).toHaveValue('Squares');
});
