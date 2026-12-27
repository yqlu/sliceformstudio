import type { Page } from '@playwright/test';
import { CATEGORIES, DESIGNS } from '../../src/site/gallery/designs.ts';
import { fileOf } from '../../src/site/gallery/drawings.ts';
import { colorsOf } from './support/strips.ts';
import { expect, test } from './support/test.ts';

const FIRST = DESIGNS[0]?.title ?? '';
const LAST = DESIGNS.at(-1)?.title ?? '';

const photoOf = (page: Page, title: string) => page.getByRole('link', { name: new RegExp(`^${title}: `) });
const large = (page: Page) => page.getByRole('dialog');
/** The design that people can see and hear of. Playwright also finds what is inert. */
const sheet = (page: Page) => large(page).locator('.place:not([inert]) [data-sheet]');
const shownPictures = (page: Page) => sheet(page).locator('img').filter({ visible: true });
const button = (page: Page, name: string) => large(page).getByRole('button', { name, exact: true });

/** They aren't in git, and a page without them has empty pictures in their places. */
async function skipWithoutPhotos(page: Page): Promise<void> {
  const address = await photoOf(page, 'Azura').getAttribute('href');
  test.skip(!address?.startsWith('/photos/'), 'Run npm run photos first');
}

/** What Back and Forward do. Playwright's own never return in an installed Firefox, not even between two plain pages. */
const travel = (page: Page, steps: -1 | 1) =>
  page.evaluate((by) => {
    setTimeout(() => history.go(by));
  }, steps);

/** The design is there: its name, its address, and its pictures where people see them, with the name right below. */
async function expectShown(page: Page, title: string): Promise<void> {
  const design = DESIGNS.find((other) => other.title === title);
  if (!design) throw new Error(`There is no ${title}`);
  await expect(large(page)).toHaveAccessibleName(`${title} (${design.year})`);
  await expect(sheet(page)).toContainText(design.description);
  await expect(large(page).locator('[aria-live]')).toHaveText(
    `${title} (${design.year}), ${design.description}`,
  );
  await expect(page).toHaveURL(new RegExp(`/gallery\\.html#${design.id}$`));
  const drawings = [
    `The tiles of ${title}, with the lines on them`,
    `The strips of ${title}, which go over and under each other`,
  ];
  const wanted = [design.shows, ...(design.diagrams === false ? [] : drawings)];
  await expect(shownPictures(page)).toHaveCount(wanted.length);
  for (const [i, name] of wanted.entries()) {
    const picture = shownPictures(page).nth(i);
    await expect(picture).toHaveAttribute('alt', name);
    await expect(picture).toBeInViewport({ ratio: 0.99 });
    await expect(picture).toHaveJSProperty('complete', true);
    expect(await picture.evaluate((img: HTMLImageElement) => img.naturalWidth), name).toBeGreaterThan(0);
  }
  await expect(sheet(page).getByRole('heading')).toBeInViewport({ ratio: 0.99 });
}

test.describe('the list', () => {
  test('has all designs in their order', async ({ page }) => {
    await page.goto('gallery.html');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Paper sliceforms');
    await expect(page.locator('main').getByRole('heading', { level: 2 })).toHaveText([
      'Beginner',
      'Intermediate',
      'Advanced',
      'Designs without diagrams',
    ]);
    await expect(page.getByRole('heading', { level: 3 })).toHaveText(
      DESIGNS.map(({ title, year }) => `${title} (${year})`),
    );
    expect(DESIGNS.length).toBe(35);
  });

  for (const { title, designs } of CATEGORIES) {
    const inApp = designs.filter(({ diagrams }) => diagrams !== false);
    if (inApp.length === 0) continue;
    test(`all links to the app open their designs as strips: ${title}`, async ({ editor, page }) => {
      test.slow();
      await page.goto('gallery.html');
      const list = page.locator('section', { has: page.getByRole('heading', { name: title, exact: true }) });
      const links = list.getByRole('link', { name: /^View in app/ });
      const addresses = await links.evaluateAll((all) => all.map((link) => link.getAttribute('href') ?? ''));
      expect(addresses).toEqual(inApp.map((design) => `/app.html?template=${fileOf(design)}&strips=true`));
      for (const address of addresses) {
        await page.goto(address);
        await editor.canvas.locator('path[data-strip]').first().waitFor({ state: 'attached' });
        await expect(colorsOf(editor)).toBeVisible();
      }
    });
  }
});

test.describe('a design in large', () => {
  test('opens with a click, and closes with Escape, the button, a click beside it, and Back', async ({
    page,
  }) => {
    await page.goto('gallery.html');
    const steps = await page.evaluate(() => history.length);
    for (const close of [
      () => page.keyboard.press('Escape'),
      () => button(page, 'Close').click(),
      () => page.mouse.click(30, 200),
      () => page.mouse.click(720, 8),
      () => travel(page, -1),
    ]) {
      await photoOf(page, 'Hibiscus').click();
      await expectShown(page, 'Hibiscus');
      await close();
      await expect(large(page)).toBeHidden();
      await expect(page).toHaveURL(/\/gallery\.html$/);
      await expect(photoOf(page, 'Hibiscus')).toBeFocused();
    }
    // However often someone does it, Back needs one step to leave the page.
    expect(await page.evaluate(() => history.length)).toBe(steps + 1);
    await travel(page, 1);
    await expectShown(page, 'Hibiscus');
  });

  test('stays open after a click on it', async ({ page }) => {
    await page.goto('gallery.html#hibiscus');
    await shownPictures(page).last().click();
    await sheet(page).getByRole('heading').click();
    await sheet(page).click({ position: { x: 3, y: 100 } });
    await expectShown(page, 'Hibiscus');
  });

  test('stays open when someone selects its name and lets go beside it', async ({ page }) => {
    await page.goto('gallery.html#hibiscus');
    await expectShown(page, 'Hibiscus');
    const name = await sheet(page).getByRole('heading').boundingBox();
    if (!name) throw new Error('Not on the screen');
    await page.mouse.move(name.x + 60, name.y + name.height / 2);
    await page.mouse.down();
    await page.mouse.move(10, name.y + name.height / 2, { steps: 5 });
    await page.mouse.up();
    await expectShown(page, 'Hibiscus');
  });

  test('the list can be seen behind it', async ({ page }) => {
    await page.goto('gallery.html#garden');
    await expectShown(page, 'Garden');
    const alpha = await large(page).evaluate((dialog) =>
      Number(/[\d.]+(?=\)$)/.exec(getComputedStyle(dialog).backgroundColor)?.[0]),
    );
    expect(alpha).toBeGreaterThan(0.5);
    expect(alpha).toBeLessThan(0.95);
  });

  test('buttons and arrow keys go on, and stop at the ends', async ({ page }) => {
    await page.goto('gallery.html');
    await photoOf(page, FIRST).click();
    await expect(button(page, 'Previous design')).toBeDisabled();
    await page.keyboard.press('ArrowLeft');
    await expectShown(page, FIRST);
    await button(page, 'Next design').click();
    await expectShown(page, 'Wreath');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expectShown(page, 'Garden');
    await button(page, 'Previous design').click();
    await expectShown(page, 'Pentille');
    // Also when a click on the picture took the keyboard away from the buttons.
    await page.mouse.click(400, 400);
    await page.keyboard.press('ArrowRight');
    await expectShown(page, 'Garden');

    for (const _ of DESIGNS) await page.keyboard.press('ArrowRight');
    await expectShown(page, LAST);
    await expect(button(page, 'Next design')).toBeDisabled();
  });

  test('its pictures load when it is opened, and nothing moves', async ({ page }) => {
    const asked: string[] = [];
    page.on('request', (request) => asked.push(new URL(request.url()).pathname));
    const ofDrawings = () => asked.filter((path) => path.endsWith('.svg') && path.includes('/gallery/'));
    const ofPhotos = () => asked.filter((path) => path.startsWith('/photos/gallery/'));
    await page.route('**/{photos,slfm_files}/gallery/undergrowth*', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 600));
      await route.continue();
    });
    await page.goto('gallery.html', { waitUntil: 'networkidle' });
    expect([...ofDrawings(), ...ofPhotos()]).toEqual([]);

    await photoOf(page, 'Undergrowth').click();
    await expect(large(page)).toBeVisible();
    const places = () =>
      shownPictures(page).evaluateAll((all) =>
        all.map((picture) => JSON.stringify(picture.getBoundingClientRect())),
      );
    const before = await places();
    await expectShown(page, 'Undergrowth');
    await expect.poll(() => ofDrawings().filter((path) => path.includes('undergrowth')).length).toBe(2);
    expect(await places()).toEqual(before);
  });

  test('leads to the app if there are diagrams', async ({ editor, page }) => {
    await page.goto('gallery.html#strata');
    await expectShown(page, 'Strata');
    await button(page, 'Next design').click();
    await expectShown(page, 'Pleiades');
    await expect(sheet(page).getByRole('link')).toHaveCount(0);
    await button(page, 'Previous design').click();
    await sheet(page).getByRole('link', { name: 'View in app' }).click();
    await expect(page).toHaveURL(/\/app\.html\?template=strata_colored&strips=true$/);
    await editor.canvas.locator('path[data-strip]').first().waitFor({ state: 'attached' });
  });

  test('closing after going on leads back to the list, to the last design', async ({ page }) => {
    await page.goto('gallery.html');
    await photoOf(page, FIRST).click();
    for (let i = 0; i < 24; i++) await page.keyboard.press('ArrowRight');
    const last = DESIGNS[24]?.title ?? '';
    await expectShown(page, last);
    await travel(page, -1);
    await expect(large(page)).toBeHidden();
    await expect(photoOf(page, last)).toBeFocused();
    await expect(photoOf(page, last)).toBeInViewport({ ratio: 1 });
    // The browser may not go back to where the list was.
    await page.waitForTimeout(200);
    await expect(photoOf(page, last)).toBeInViewport({ ratio: 1 });
  });

  test('has an address of its own', async ({ page }) => {
    await page.goto('gallery.html#girih_ii');
    await expectShown(page, 'Girih II');
    await page.reload();
    await expectShown(page, 'Girih II');
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(/\/gallery\.html$/);
    await expect(photoOf(page, 'Girih II')).toBeInViewport({ ratio: 1 });

    await page.goto('gallery.html#no_such_design');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(large(page)).toBeHidden();
  });

  test('Back from the app shows it again, and Back after a link to it leaves the page', async ({
    page,
    browserName,
  }) => {
    test.skip(browserName === 'firefox', 'Playwright loses a page that Firefox takes out of its memory');
    await page.goto('changelog.html');
    await page.goto('gallery.html#strata');
    await expectShown(page, 'Strata');
    await sheet(page).getByRole('link', { name: 'View in app' }).click();
    await expect(page).toHaveURL(/\/app\.html/);
    await travel(page, -1);
    await expectShown(page, 'Strata');
    // It wasn't opened from the list, so closing it isn't a step.
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(/\/gallery\.html$/);
    await travel(page, -1);
    await expect(page).toHaveURL(/\/changelog\.html$/);
  });

  test('stays the same when the window gets another size', async ({ page }) => {
    await page.goto('gallery.html#sunburst');
    await expectShown(page, 'Sunburst');
    for (const [width, height] of [
      [1024, 768],
      [667, 375],
      [375, 667],
      [1440, 900],
    ] as const) {
      await page.setViewportSize({ width, height });
      await expectShown(page, 'Sunburst');
    }
  });

  for (const [width, height] of [
    [1440, 900],
    [768, 1024],
    [667, 375],
    [375, 667],
  ] as const) {
    test(`every picture fits into ${width} × ${height} px with its name right below, and is no larger than it is`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await page.goto('gallery.html');
      await photoOf(page, FIRST).click();
      const row = await page.locator('#viewer-row').boundingBox();
      if (!row) throw new Error('Not on the screen');
      for (const { title } of DESIGNS) {
        await expect(large(page)).toHaveAccessibleName(new RegExp(`^${title} \\(`));
        const pictures = await shownPictures(page).evaluateAll((all) =>
          all.map((picture) => {
            const { left, right, top, bottom, width } = picture.getBoundingClientRect();
            // Drawings are sharp in any size.
            const zoom = picture.getAttribute('src')?.endsWith('.svg')
              ? 1
              : width / Number(picture.getAttribute('width'));
            return { left, right, top, bottom, zoom };
          }),
        );
        for (const { left, right, top, bottom, zoom } of pictures) {
          expect(left, title).toBeGreaterThanOrEqual(row.x - 0.5);
          expect(right, title).toBeLessThanOrEqual(row.x + row.width + 0.5);
          expect(top, title).toBeGreaterThanOrEqual(row.y);
          expect(bottom, title).toBeLessThanOrEqual(row.y + row.height);
          expect(Math.min(right - left, bottom - top), title).toBeGreaterThan(120);
          expect(zoom, title).toBeLessThanOrEqual(1.001);
        }
        const name = await sheet(page).getByRole('heading').boundingBox();
        if (!name) throw new Error('Not on the screen');
        const end = Math.max(...pictures.map(({ bottom }) => bottom));
        expect(name.y, title).toBeGreaterThanOrEqual(end);
        expect(name.y - end, title).toBeLessThan(24);
        const card = await sheet(page).boundingBox();
        if (!card) throw new Error('Not on the screen');
        expect(card.y, title).toBeGreaterThanOrEqual(0);
        expect(card.y + card.height, title).toBeLessThanOrEqual(height);
        for (const place of ['Close', 'Previous design', 'Next design']) {
          const beside = await button(page, place).boundingBox();
          if (!beside) throw new Error('Not on the screen');
          const isApart =
            beside.x >= card.x + card.width ||
            beside.x + beside.width <= card.x ||
            beside.y >= card.y + card.height ||
            beside.y + beside.height <= card.y;
          expect(isApart, `${place} next to ${title}`).toBe(true);
        }
        await page.keyboard.press('ArrowRight');
      }
    });
  }

  test('a click with Ctrl leaves the picture to the browser', async ({ context, page }) => {
    await page.goto('gallery.html');
    await skipWithoutPhotos(page);
    const opened = context.waitForEvent('page');
    await photoOf(page, 'Azura').click({ modifiers: ['ControlOrMeta'] });
    await (await opened).close();
    await expect(large(page)).toBeHidden();
  });
});

test.describe('without a script', () => {
  test.use({ javaScriptEnabled: false });

  test('photos lead to the large ones', async ({ page, request }) => {
    await page.goto('gallery.html');
    await expect(large(page)).toBeHidden();
    await skipWithoutPhotos(page);
    const address = (await photoOf(page, 'Azura').getAttribute('href')) ?? '';
    expect((await request.get(address)).headers()['content-type']).toBe('image/webp');
  });
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 375, height: 667 }, hasTouch: true });
  test.skip(({ browserName }) => browserName !== 'chromium', 'Only Chromium has fingers in tests');

  test('swiping goes on, one design at a time', async ({ editor, page }) => {
    await page.goto('gallery.html');
    await photoOf(page, 'Wreath').tap();
    await expectShown(page, 'Wreath');
    const swipe = (from: number, to: number) =>
      editor.touch([{ from: { x: from, y: 300 }, to: { x: to, y: 310 } }]);
    await swipe(330, 60);
    await expectShown(page, 'Pentille');
    await swipe(330, 60);
    await expectShown(page, 'Garden');
    await swipe(60, 330);
    await expectShown(page, 'Pentille');
    await travel(page, -1);
    await expect(large(page)).toBeHidden();
    await expect(page).toHaveURL(/\/gallery\.html$/);
  });
});
