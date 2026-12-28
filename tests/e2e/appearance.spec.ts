import type { Locator, Page } from '@playwright/test';
import { corpusText } from '../support/recordings.ts';
import { ColorList } from './support/colorList.ts';
import { EditorPage } from './support/editorPage.ts';
import { pictureBy, readPicture, shareWith } from './support/pictures.ts';
import { ADDRESSES } from './support/site.ts';
import { switchTo } from './support/strips.ts';
import { expect, test } from './support/test.ts';
import { colorAt } from './support/tileParts.ts';

type Choice = 'Same as system' | 'Light' | 'Dark';

const CANVAS = { light: 'rgb(255, 255, 255)', dark: 'rgb(20, 24, 31)' };
const [WHITE, DARK] = [[255, 255, 255] as const, [20, 24, 31] as const];
const TILE = { light: [248, 250, 252], dark: [27, 33, 42] } as const;

const option = (page: Page, name: Choice): Locator => page.getByRole('menuitemradio', { name, exact: true });
async function choose({ page }: EditorPage, name: Choice): Promise<void> {
  if (!(await option(page, name).isVisible())) await page.getByLabel('More options').click();
  await option(page, name).click();
}
async function saved(editor: EditorPage, format: RegExp): Promise<Buffer> {
  const { page } = editor;
  await editor.button('Download picture').click();
  const dialog = page.getByRole('dialog', { name: 'Download picture' });
  await dialog.getByRole('radio', { name: format }).click();
  const { bytes } = await pictureBy(page, () =>
    dialog.getByRole('button', { name: 'Download', exact: true }).click(),
  );
  return bytes;
}
const expectCanvas = ({ canvas }: EditorPage, mode: keyof typeof CANVAS) =>
  expect(canvas).toHaveCSS('background-color', CANVAS[mode]);
/** What the page tells browsers that color their own bars. */
const barColor = (page: Page) =>
  page
    .locator('meta[name="theme-color"]')
    .evaluateAll((all) =>
      all.flatMap((meta) =>
        meta instanceof HTMLMetaElement && matchMedia(meta.media).matches ? meta.content : [],
      ),
    );

test('without a choice, the app is as the system is, also when that changes', async ({ editor, page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await editor.open('festival');
  await expectCanvas(editor, 'light');
  expect(await barColor(page)).toEqual(['#f3f5f8']);
  await page.emulateMedia({ colorScheme: 'dark' });
  await expectCanvas(editor, 'dark');
  expect(await barColor(page)).toEqual(['#1d232d']);
  await page.emulateMedia({ colorScheme: 'light' });
  await expectCanvas(editor, 'light');
});

test('a choice in the menu shows at once, stays, and can be taken back', async ({ editor, page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await editor.open('festival');
  await page.getByLabel('More options').click();
  await expect(option(page, 'Same as system')).toBeChecked();
  await choose(editor, 'Dark');
  await expectCanvas(editor, 'dark');
  expect(await barColor(page)).toEqual(['#1d232d']);
  // The menu is still open, to try another one.
  await expect(option(page, 'Dark')).toBeChecked();
  await expect(option(page, 'Same as system')).not.toBeChecked();

  await page.reload();
  await expectCanvas(editor, 'dark');
  await page.emulateMedia({ colorScheme: 'dark' });
  await choose(editor, 'Light');
  await expectCanvas(editor, 'light');
  expect(await barColor(page)).toEqual(['#f3f5f8']);

  await choose(editor, 'Same as system');
  await expectCanvas(editor, 'dark');
  await page.reload();
  await expectCanvas(editor, 'dark');
});

test('other tabs follow at once', async ({ editor, page, context }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  const other = new EditorPage(await context.newPage());
  const pages = await context.newPage();
  for (const one of [other.page, pages]) await one.emulateMedia({ colorScheme: 'light' });
  await other.open('festival');
  await pages.goto('/changelog.html');
  await editor.open('festival');
  await other.page.getByLabel('More options').click();
  await choose(editor, 'Dark');
  await expectCanvas(other, 'dark');
  await expect(option(other.page, 'Dark')).toBeChecked();
  await expect(pages.locator('body')).toHaveCSS('background-color', CANVAS.dark);
  await choose(other, 'Same as system');
  await expectCanvas(editor, 'light');
  await expect(option(page, 'Same as system')).toBeChecked();
  expect(other.complaints).toEqual([]);
});

test('a page that the browser has kept as it was has the latest choice when someone comes back', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/changelog.html');
  const body = page.locator('body');
  await expect(body).toHaveCSS('background-color', CANVAS.light);
  // Made up, because Playwright turns this off in Chromium and loses such a page in Firefox.
  await page.evaluate(() => {
    localStorage.setItem('sliceform-studio/appearance', 'dark');
    dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  });
  await expect(body).toHaveCSS('background-color', CANVAS.dark);
});

test('if the browser doesn’t let the page store anything, the choice lasts as long as the page', async ({
  editor,
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get: () => {
        throw new DOMException('No', 'SecurityError');
      },
    });
  });
  await editor.open('festival');
  await expectCanvas(editor, 'light');
  await choose(editor, 'Dark');
  await expectCanvas(editor, 'dark');
  await expect(option(page, 'Dark')).toBeChecked();
});

for (const [system, chosen] of [
  ['light', 'dark'],
  ['dark', 'light'],
] as const) {
  test.describe(`where the system is ${system} and someone has chosen ${chosen}`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: system });
      await page.goto('/404.html');
      await page.evaluate((value) => localStorage.setItem('sliceform-studio/appearance', value), chosen);
    });

    test('nothing is ever drawn in the wrong colors', async ({ editor, page }) => {
      // The background of the page in every frame, as it is right before that is drawn.
      await page.addInitScript(() => {
        const drawn: string[] = [];
        Object.assign(window, { drawn });
        const look = () => {
          if (document.body) drawn.push(getComputedStyle(document.body).backgroundColor);
          requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      });
      // The editor itself comes later.
      let letGo = () => {};
      const isHeld = new Promise<void>((resolve) => {
        letGo = resolve;
      });
      await page.route('**/_astro/*.js', async (route) => {
        await isHeld;
        await route.continue();
      });
      await page.goto('/app.html', { waitUntil: 'commit' });
      await expect.poll(() => colorAt(editor, { x: 700, y: 400 })).toBe(CANVAS[chosen]);
      letGo();
      await editor.canvas.waitFor();
      const drawn: readonly string[] = await page.evaluate(() => Reflect.get(window, 'drawn'));
      const table = { light: 'rgb(243, 245, 248)', dark: 'rgb(29, 35, 45)' };
      expect(drawn).toContain(table[chosen]);
      expect(drawn).not.toContain(table[system]);
    });

    test('all pages and the pictures of designs follow the choice', async ({ editor, page }) => {
      for (const address of ADDRESSES) {
        await page.goto(address);
        await expect(page.locator('html'), address).toHaveCSS('color-scheme', chosen);
      }
      await editor.open();
      // In a file of its own
      const picture = editor.button('Squares').locator('img').filter({ visible: true });
      const tiles = async () => shareWith(await readPicture(await picture.screenshot()), TILE[chosen]);
      await expect.poll(tiles).toBeGreaterThan(0.2);
      await choose(editor, 'Same as system');
      await expect.poll(tiles).toBe(0);
    });
  });
}

test('designs in the storage of the browser have pictures in both modes', async ({ editor, page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await editor.open();
  // As the app has always stored them.
  await page.evaluate((text) => {
    const about = { name: 'before', changedAt: Date.now(), isSaved: false };
    localStorage.setItem('sliceform-studio/design/old', `${JSON.stringify(about)}\n${text}`);
  }, corpusText('starter/squares'));
  await page.reload();
  const picture = page
    .getByRole('button', { name: /^before/ })
    .locator('img')
    .filter({ visible: true });
  const tiles = async (mode: keyof typeof TILE) =>
    shareWith(await readPicture(await picture.screenshot()), TILE[mode]);
  await expect.poll(() => tiles('light')).toBeGreaterThan(0.2);
  await choose(editor, 'Dark');
  await expect.poll(() => tiles('dark')).toBeGreaterThan(0.2);
});

test.describe('strips in dark mode', () => {
  const outlines = ({ canvas }: EditorPage) =>
    canvas.locator('path[data-strip]').evaluateAll((paths) => {
      const found = paths.map((path) => {
        const { fill, stroke } = getComputedStyle(path);
        return `${fill} in ${stroke}`;
      });
      return [...new Set(found)];
    });
  /** In any order. */
  const expectOutlines = async (editor: EditorPage, expected: readonly string[]) =>
    expect.poll(async () => (await outlines(editor)).toSorted()).toEqual(expected.toSorted());
  const RED_IN_BLACK = 'rgb(244, 67, 54) in rgb(0, 0, 0)';
  const YELLOW_IN_BLACK = 'rgb(255, 235, 59) in rgb(0, 0, 0)';

  test('keep their colors, and only dark ones have a light outline', async ({ editor, page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    const text = corpusText('gallery/festival_colored')
      .replaceAll(/#9C26B0/gi, '#212121')
      .replaceAll(/#FF9800/gi, '#1A237E');
    await editor.openText(text, 'dark_strips');
    await switchTo(page, 'Strips');
    const inLight = [
      'rgb(26, 35, 126) in rgb(0, 0, 0)',
      'rgb(33, 33, 33) in rgb(0, 0, 0)',
      RED_IN_BLACK,
      YELLOW_IN_BLACK,
    ];
    await expectOutlines(editor, inLight);
    await choose(editor, 'Dark');
    await expectOutlines(editor, [
      'rgb(26, 35, 126) in rgb(216, 222, 232)',
      'rgb(33, 33, 33) in rgb(216, 222, 232)',
      RED_IN_BLACK,
      YELLOW_IN_BLACK,
    ]);
    await choose(editor, 'Light');
    await expectOutlines(editor, inLight);
  });

  test('without a color are as light as in light mode', async ({ editor, page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await editor.open('festival');
    await switchTo(page, 'Strips');
    await expectOutlines(editor, ['rgb(220, 220, 220) in rgb(0, 0, 0)']);
  });

  test('stand out while something is about them', async ({ editor, page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await editor.open('festival_colored');
    await switchTo(page, 'Strips');
    await new ColorList(editor).brush('Yellow').hover();
    await expectOutlines(editor, [YELLOW_IN_BLACK, 'rgb(70, 82, 101) in none']);
  });

  test('are downloaded as the canvas shows them, and as an SVG without anything behind them', async ({
    editor,
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    // It has strips that are as dark as the canvas.
    await editor.open('cathedral_colored');
    await switchTo(page, 'Strips');
    for (const mode of ['Light', 'Dark'] as const) {
      await choose(editor, mode);
      await page.keyboard.press('Escape');
      const png = await readPicture(await saved(editor, /^Small PNG/));
      const [ground, other] = mode === 'Light' ? [WHITE, DARK] : [DARK, WHITE];
      // Not right at the edge, which can lie within a px.
      expect(png.at(3, 3)).toEqual(ground);
      expect(shareWith(png, ground)).toBeGreaterThan(0.2);
      expect(shareWith(png, other)).toBeLessThan(0.01);
      const svg = (await saved(editor, /^SVG/)).toString('utf8');
      expect(svg).not.toContain('<rect');
      expect(svg.includes(' stroke="#d8dee8"')).toBe(mode === 'Dark');
    }
  });
});

test('the sheet of a cutting template is white paper in dark mode too', async ({ editor, page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await editor.open('festival_colored');
  await switchTo(page, 'Strips');
  await new ColorList(editor).scissors('Red').click();
  const sheet = page.getByRole('region', { name: 'Preview of the sheet' }).locator('rect');
  const { x, y, width, height } = (await sheet.boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
  expect(await colorAt(editor, { x: x + width / 3, y: y + height / 2 })).toBe(CANVAS.light);
});

test.describe('in a browser that doesn’t know light-dark()', () => {
  test.use({ colorScheme: 'dark' });
  test.beforeEach(async ({ context }) => {
    // For these browsers it is just a word.
    await context.route(/\.css$/, async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, body: (await response.text()).replaceAll('light-dark(', 'unknown(') });
    });
    await context.addInitScript(() => {
      const supports = CSS.supports.bind(CSS);
      CSS.supports = (name: string, value?: string) =>
        !`${name}${value}`.includes('light-dark(') &&
        (value === undefined ? supports(name) : supports(name, value));
    });
  });

  test('the app has all its light colors, and no choice', async ({ editor, page }) => {
    await editor.open('festival');
    await expectCanvas(editor, 'light');
    expect(await barColor(page)).toEqual(['#f3f5f8']);
    const tiles = async () => shareWith(await readPicture(await editor.canvas.screenshot()), TILE.light);
    await expect.poll(tiles).toBeGreaterThan(0.1);
    await editor.button('Add tile').click();
    const dialog = page.getByRole('dialog', { name: 'Add tile' });
    await expect(dialog).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await expect(dialog.getByRole('button', { name: 'Add tile' })).toHaveCSS(
      'background-color',
      'rgb(29, 95, 209)',
    );
    await page.keyboard.press('Escape');
    await page.getByLabel('More options').click();
    await expect(page.getByRole('menuitem', { name: 'Clear the canvas' })).toBeVisible();
    await expect(option(page, 'Dark')).toHaveCount(0);
  });

  test('so have pictures of strips', async ({ editor, page }) => {
    await editor.open('cathedral_colored');
    await switchTo(page, 'Strips');
    expect((await readPicture(await saved(editor, /^Small PNG/))).at(3, 3)).toEqual(WHITE);
    expect((await saved(editor, /^SVG/)).toString('utf8')).not.toContain('#d8dee8');
  });

  test('so have the pages and their pictures', async ({ page }) => {
    await page.goto('/gallery.html#festival');
    const drawing = page
      .getByAltText('The tiles of Festival, with the lines on them')
      .filter({ visible: true });
    const tiles = async () => shareWith(await readPicture(await drawing.screenshot()), TILE.light);
    await expect.poll(tiles).toBeGreaterThan(0.1);
    await page.goto('/docs.html');
    await expect(page.locator('body')).toHaveCSS('background-color', CANVAS.light);
    await expect(page.locator('body')).toHaveCSS('color', 'rgb(24, 33, 47)');
    await expect(page.getByRole('button', { name: 'Appearance' })).toBeHidden();
    await expect(page.locator('img[src*="-dark."]').filter({ visible: true })).toHaveCount(0);
  });
});
