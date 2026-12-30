import type { Locator, Page } from '@playwright/test';
import { MODES, type Mode } from '../../src/editor/drawing/colorModes.ts';
import { readPicture, shareOf } from './support/pictures.ts';
import { expect, test } from './support/test.ts';

const CANVAS = { light: [255, 255, 255], dark: [20, 24, 31] } as const;
const TILE = { light: [248, 250, 252], dark: [27, 33, 42] } as const;
const WITH_PICTURES = ['/tutorial.html', '/docs.html'];

const button = (page: Page) => page.getByRole('button', { name: 'Appearance' });
const option = (page: Page, name: string): Locator =>
  page.getByRole('radiogroup', { name: 'Appearance' }).getByRole('radio', { name, exact: true });
const expectMode = (page: Page, mode: Mode) =>
  expect(page.locator('body')).toHaveCSS('background-color', `rgb(${CANVAS[mode].join(', ')})`);
const other = (mode: Mode): Mode => (mode === 'light' ? 'dark' : 'light');
/** As if someone had chosen it on an earlier visit. */
const choose = (page: Page, mode: Mode) =>
  page.addInitScript((value) => localStorage.setItem('sliceform-studio/appearance', value), mode);
const placeOf = async (part: Locator) => {
  const box = await part.boundingBox();
  if (!box) throw new Error('It is not on the screen');
  return box;
};
/** The share of px with about this color. Pictures of the app are compressed. */
const share = async (part: Locator, color: readonly [number, number, number]) =>
  shareOf(await readPicture(await part.screenshot()), (found) =>
    found.every((value, i) => Math.abs(value - (color[i] ?? 0)) <= 2),
  );

test('the choice is in the top bar, and is the same one as in the app', async ({ page, context }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/changelog.html');
  await button(page).click();
  await expect(option(page, 'Same as system')).toBeChecked();
  await option(page, 'Dark').check();
  await expectMode(page, 'dark');
  // It stays open, to try another one.
  await expect(option(page, 'Dark')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(option(page, 'Dark')).toBeHidden();
  await expect(button(page)).toBeFocused();

  const app = await context.newPage();
  await app.emulateMedia({ colorScheme: 'light' });
  await app.goto('/app.html');
  await expect(app.getByRole('region', { name: 'Canvas' })).toHaveCSS('background-color', 'rgb(20, 24, 31)');
  await app.getByLabel('More options').click();
  await expect(app.getByRole('menuitemradio', { name: 'Dark' })).toBeChecked();
  await app.getByRole('menuitemradio', { name: 'Light' }).click();
  await expectMode(page, 'light');
  await button(page).click();
  await expect(option(page, 'Light')).toBeChecked();
});

test('after the way back to a page, the choice that counts is checked, and any other can be picked', async ({
  page,
  browserName,
}) => {
  test.skip(browserName === 'firefox', 'Playwright loses a page that Firefox takes out of its memory');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/gallery.html');
  await button(page).click();
  await option(page, 'Dark').check();
  await page.goto('/app.html');
  await page.getByLabel('More options').click();
  await page.getByRole('menuitemradio', { name: 'Light' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-appearance', 'light');
  await page.goBack();
  await expectMode(page, 'light');
  await button(page).click();
  await expect(option(page, 'Light')).toBeChecked();
  await option(page, 'Dark').check();
  await expectMode(page, 'dark');
});

test('the ring around the button is whole', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/gallery.html');
  await page.getByRole('banner').getByRole('link', { name: 'Changelog' }).focus();
  await page.keyboard.press('Tab');
  await expect(button(page)).toBeFocused();
  const { x, y, width, height } = await placeOf(button(page));
  // It is 2 px wide and lies inside, because the button ends at the edge of the window.
  const [across, down] = [
    { x: x + 6, width: width - 12 },
    { y: y + 6, height: height - 12 },
  ];
  for (const side of [
    { ...across, y, height: 2 },
    { ...across, y: y + height - 2, height: 2 },
    { ...down, x, width: 2 },
    { ...down, x: x + width - 2, width: 2 },
  ]) {
    // It is there a frame later.
    await expect
      .poll(async () => {
        const picture = await readPicture(await page.screenshot({ clip: side }));
        return shareOf(picture, ([red, , blue]) => blue - red > 100);
      })
      .toBeGreaterThan(0.9);
  }
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 375, height: 667 } });

  test('the choice is in the menu, also with the keyboard', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/changelog.html');
    await expect(button(page)).toBeHidden();
    await page.getByRole('button', { name: 'Pages' }).click();
    await expect(option(page, 'Dark')).toBeInViewport({ ratio: 1 });
    await option(page, 'Same as system').focus();
    await page.keyboard.press('ArrowDown');
    await expect(option(page, 'Light')).toBeChecked();
    await expectMode(page, 'light');
  });
});

test.describe('without a script', () => {
  test.use({ javaScriptEnabled: false });

  for (const mode of MODES) {
    test(`a page is ${mode} as the system is, and has no choice`, async ({ page, browserName }) => {
      await page.emulateMedia({ colorScheme: mode });
      await page.goto('/tutorial.html');
      await expectMode(page, mode);
      // Playwright can turn scripts off in Firefox, but style sheets there don't hear of it.
      if (browserName === 'chromium') await expect(button(page)).toBeHidden();
      const start = page.getByAltText(/^The start page/).filter({ visible: true });
      await expect(start).toHaveCount(1);
      await start.scrollIntoViewIfNeeded();
      await expect(start).toHaveJSProperty('complete', true);
      expect(await share(start, CANVAS[mode])).toBeGreaterThan(0.3);
    });
  }
});

for (const mode of MODES) {
  test.describe(`where someone has chosen ${mode} and the system is the other`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: other(mode) });
      await choose(page, mode);
    });

    for (const address of WITH_PICTURES) {
      test(`${address} loads and shows only the pictures of the app for that`, async ({ page }) => {
        const asked = new Set<string>();
        page.on('request', (request) => {
          const { pathname } = new URL(request.url());
          // Blender looks the same in both modes.
          if (/^\/_astro\/(?!blender\.).*\.(avif|webm)$/.test(pathname)) asked.add(pathname);
        });
        await page.goto(address);
        const all = page.locator(':is(img[src^="/_astro/"]:not([src*="/blender."]), video)');
        const shown = all.filter({ visible: true });
        for (const picture of await shown.all()) await picture.scrollIntoViewIfNeeded();
        const count = await shown.count();
        expect(count).toBeGreaterThan(3);
        // One for each mode, and of a clip another one for paper.
        const clips = await shown.and(page.locator('video')).count();
        await expect(all).toHaveCount(2 * count + clips);
        await expect.poll(() => asked.size).toBeGreaterThanOrEqual(count);
        expect([...asked].filter((name) => name.includes('-dark.') !== (mode === 'dark'))).toEqual([]);
      });
    }

    // Playwright's browsers would also show a file in the right colors that asks for them itself, but Safari wouldn't.
    test('all drawings follow the choice, and only the files for that are loaded', async ({ page }) => {
      const asked = new Set<string>();
      page.on('request', (request) => {
        const { pathname } = new URL(request.url());
        if (/^\/slfm_files\/.*\.svg$/.test(pathname)) asked.add(pathname);
      });
      for (const [address, name, count] of [
        ['/', /^Large round tiles with sixteen sides/, 3],
        // It has loaded the ones next to it too.
        ['/gallery.html#festival', 'The tiles of Festival, with the lines on them', 6],
        ['/docs.html', 'Hexagons, each with a motif', 3],
      ] as const) {
        asked.clear();
        await page.goto(address);
        const drawing = page.getByAltText(name).filter({ visible: true });
        await expect(drawing).toHaveCount(1);
        await drawing.scrollIntoViewIfNeeded();
        await expect.poll(() => share(drawing, TILE[mode]), address).toBeGreaterThan(0.1);
        await expect.poll(() => asked.size, address).toBeGreaterThanOrEqual(count);
        expect([...asked].filter((file) => file.endsWith('-dark.svg') !== (mode === 'dark'))).toEqual([]);
      }
      // This one is a drawing on paper.
      const strips = page.getByRole('img', { name: /^Two long strips/ });
      expect(await share(strips, CANVAS.light)).toBeGreaterThan(0.5);
    });
  });
}

test.describe('with motion', () => {
  test.use({ hasMotion: true });

  test('when the mode changes, nothing moves, and a clip goes on in the other one', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/tutorial.html');
    const shown = page.locator('video').filter({ visible: true }).first();
    await shown.scrollIntoViewIfNeeded();
    const state = () =>
      shown.evaluate((clip: HTMLVideoElement) => {
        const { currentTime, paused, src } = clip;
        return {
          currentTime,
          paused,
          isDark: src.includes('-dark.'),
          place: clip.getBoundingClientRect().toJSON(),
        };
      });
    await expect.poll(async () => (await state()).currentTime).toBeGreaterThan(1);
    const before = await state();
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect.poll(async () => (await state()).currentTime).toBeGreaterThan(before.currentTime);
    // Until the picture above it has loaded, a browser counts its line as a part of it. Then everything below is 1 px higher.
    await expect.poll(state).toMatchObject({ paused: false, isDark: true, place: before.place });
    const isPlaying = (clip: HTMLVideoElement) => !clip.paused;
    expect(await page.locator('video').filter({ visible: false }).first().evaluate(isPlaying)).toBe(false);

    // One that has ended doesn't play again.
    await expect.poll(async () => (await state()).paused, { timeout: 10_000 }).toBe(true);
    const { currentTime } = await state();
    await page.emulateMedia({ colorScheme: 'light' });
    await expect.poll(state).toMatchObject({ currentTime, paused: true, isDark: false });
  });
});

test.describe('on paper, a page is light with light pictures', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Only Chromium can pretend to print');

  for (const [name, system, chosen] of [
    ['where someone has chosen dark', 'light', 'dark'],
    ['where the system is dark', 'dark', 'system'],
  ] as const) {
    test(name, async ({ page }) => {
      await page.addInitScript((value) => localStorage.setItem('sliceform-studio/appearance', value), chosen);
      await page.emulateMedia({ colorScheme: system });
      await page.goto('/tutorial.html');
      await expectMode(page, 'dark');
      // Browsers print with the light colors if a page leaves that to them.
      await page.emulateMedia({ media: 'print', colorScheme: 'light' });
      await expectMode(page, 'light');
      const shown = page.locator(':is(img[src^="/_astro/"], video)').filter({ visible: true });
      await expect(shown.first()).toBeVisible();
      const names = await shown.evaluateAll((all) =>
        all.map((one) => `${one.tagName} ${one.getAttribute('src')}`),
      );
      // A clip is its first picture there.
      expect(names.filter((one) => one.includes('-dark.') || one.startsWith('VIDEO'))).toEqual([]);
      expect(names.length).toBeGreaterThan(8);
    });
  }
});
