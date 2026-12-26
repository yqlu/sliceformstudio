import type { Page } from '@playwright/test';
import { CATEGORIES, DESIGNS } from '../../src/site/gallery/designs.ts';
import { colorsOf } from './support/strips.ts';
import { expect, test } from './support/test.ts';

const FIRST = DESIGNS[0]?.title ?? '';
const LAST = DESIGNS.at(-1)?.title ?? '';

const photoOf = (page: Page, title: string) => page.getByRole('link', { name: new RegExp(`^${title}: `) });
const large = (page: Page) => page.getByRole('dialog');
/** The pictures that people can see and hear of. Playwright also finds what is inert. */
const shownParts = (page: Page) => large(page).locator('.place:not([inert]) [data-part]');
const button = (page: Page, name: string) => large(page).getByRole('button', { name, exact: true });

/** What Back and Forward do. Playwright's own never return in an installed Firefox, not even between two plain pages. */
const travel = (page: Page, steps: -1 | 1) =>
  page.evaluate((by) => {
    setTimeout(() => history.go(by));
  }, steps);

/** The design is there: its name, its address, and its pictures where people see them. */
async function expectShown(page: Page, title: string): Promise<void> {
  const design = DESIGNS.find((other) => other.title === title);
  if (!design) throw new Error(`There is no ${title}`);
  await expect(large(page)).toHaveAccessibleName(`${title} (${design.year})`);
  await expect(large(page)).toContainText(design.description);
  await expect(page).toHaveURL(new RegExp(`/gallery\\.html#${design.id}$`));
  const drawings = [`The tiles of ${title}, `, `The strips of ${title}, `];
  const names = {
    photo: design.diagrams === 'lost' ? [] : [design.shows],
    drawings: design.diagrams === undefined ? [] : drawings,
  };
  const wanted = [...names.photo, ...names.drawings];
  await expect(shownParts(page)).toHaveCount(wanted.length);
  for (const [i, name] of wanted.entries()) {
    const part = shownParts(page).nth(i);
    await expect(part.getByAltText(name)).toBeVisible();
    await expect(large(page).locator('.place:not([inert]) [data-part]').nth(i)).toBeInViewport({
      ratio: 0.99,
    });
  }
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
    const inApp = designs.filter(({ diagrams }) => diagrams !== undefined);
    if (inApp.length === 0) continue;
    test(`all links to the app open their designs as strips: ${title}`, async ({ editor, page }) => {
      test.slow();
      await page.goto('gallery.html');
      const list = page.locator('section', { has: page.getByRole('heading', { name: title, exact: true }) });
      const links = list.getByRole('link', { name: /^View in app/ });
      const addresses = await links.evaluateAll((all) => all.map((link) => link.getAttribute('href') ?? ''));
      expect(addresses).toEqual(inApp.map(({ id }) => `/app.html?template=${id}&strips=true`));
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
      () => page.mouse.click(720, 60),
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

  test('leads to the app if there are diagrams', async ({ editor, page }) => {
    await page.goto('gallery.html#strata');
    await expectShown(page, 'Strata');
    await button(page, 'Next design').click();
    await expectShown(page, 'Pleiades');
    await expect(large(page).getByRole('link')).toHaveCount(0);
    await button(page, 'Previous design').click();
    await large(page).getByRole('link', { name: 'View in app' }).click();
    await expect(page).toHaveURL(/\/app\.html\?template=strata&strips=true$/);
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
    await large(page).getByRole('link', { name: 'View in app' }).click();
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
    [375, 667],
  ] as const) {
    test(`every picture fits into ${width} × ${height} px, and is no larger than it is`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto('gallery.html');
      await photoOf(page, FIRST).click();
      const row = await page.locator('#viewer-row').boundingBox();
      if (!row) throw new Error('Not on the screen');
      for (const { title } of DESIGNS) {
        await expect(large(page)).toHaveAccessibleName(new RegExp(`^${title} \\(`));
        const parts = await shownParts(page).evaluateAll((all) =>
          all.map((part) => {
            const picture = part.querySelector('img');
            const { left, right, top, bottom } = part.getBoundingClientRect();
            const zoom =
              (picture?.getBoundingClientRect().width ?? 0) / Number(picture?.getAttribute('width'));
            return { left, right, top, bottom, zoom };
          }),
        );
        for (const { left, right, top, bottom, zoom } of parts) {
          expect(left, title).toBeGreaterThanOrEqual(row.x - 0.5);
          expect(right, title).toBeLessThanOrEqual(row.x + row.width + 0.5);
          expect(top, title).toBeGreaterThanOrEqual(row.y);
          expect(bottom, title).toBeLessThanOrEqual(row.y + row.height);
          expect(Math.min(right - left, bottom - top), title).toBeGreaterThan(120);
          expect(zoom, title).toBeLessThanOrEqual(1.001);
        }
        await page.keyboard.press('ArrowRight');
      }
    });
  }

  test('a click with Ctrl leaves the picture to the browser', async ({ context, page }) => {
    await page.goto('gallery.html');
    const opened = context.waitForEvent('page');
    // Its picture is there without the photos too.
    await photoOf(page, 'Azura').click({ modifiers: ['ControlOrMeta'] });
    await (await opened).close();
    await expect(large(page)).toBeHidden();
  });
});

test.describe('without a script', () => {
  test.use({ javaScriptEnabled: false });

  test('photos lead to the large pictures', async ({ page, request }) => {
    await page.goto('gallery.html');
    await expect(large(page)).toBeHidden();
    const address = (await photoOf(page, 'Azura').getAttribute('href')) ?? '';
    expect((await request.get(address)).headers()['content-type']).toBe('image/avif');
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
