import { expect, test } from '@playwright/test';
import { ADDRESSES } from './support/site.ts';

const NAMES = ['Home', 'Gallery', 'App', 'Tutorial', 'Docs', 'Changelog'];
/** Those with the bar and the footer of the site. */
const PAGES = ADDRESSES.filter((address) => address !== '/app.html' && address !== '/strips.html');

for (const [name, address] of [
  ['Home', '/'],
  ['Changelog', '/changelog.html'],
] as const) {
  test(`the bar of ${address} names all pages and marks the open one`, async ({ page }) => {
    await page.goto(address);
    const links = page.getByRole('navigation', { name: 'Pages' }).getByRole('link');
    await expect(links).toHaveText(NAMES);
    await expect(links.and(page.locator('[aria-current="page"]'))).toHaveText([name]);
    await expect(page.getByRole('button', { name: 'Pages' })).toBeHidden();
  });
}

test('the names in the bar are as high as the bar and touch each other', async ({ page }) => {
  await page.goto('/docs.html');
  const bar = await page.getByRole('banner').evaluate((it) => it.clientHeight);
  const places = await page
    .getByRole('navigation', { name: 'Pages' })
    .getByRole('link')
    .evaluateAll((links) => links.map((link) => link.getBoundingClientRect().toJSON()));
  expect(places).toHaveLength(NAMES.length);
  for (const [i, { top, height, right }] of places.entries()) {
    expect([top, height]).toEqual([0, bar]);
    if (i + 1 < places.length) expect(places[i + 1].left).toBeCloseTo(right, 1);
  }
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 375, height: 667 } });

  test('the pages are in a menu, which opens and closes', async ({ page }) => {
    await page.goto('/changelog.html');
    const button = page.getByRole('button', { name: 'Pages' });
    const links = page.getByRole('navigation', { name: 'Pages' }).getByRole('link');
    await expect(links).toHaveCount(0);

    await button.click();
    await expect(links).toHaveText(NAMES);
    await expect(links.last()).toBeInViewport({ ratio: 1 });
    await page.keyboard.press('Escape');
    await expect(links).toHaveCount(0);
    await expect(button).toBeFocused();

    await page.keyboard.press('Enter');
    await expect(links).toHaveCount(NAMES.length);
    await page.mouse.click(180, 600);
    await expect(links).toHaveCount(0);

    await button.click();
    await links.getByText('Home').click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sliceform Studio');
  });

  for (const address of PAGES) {
    test(`${address} is no wider than the screen`, async ({ page }) => {
      await page.goto(address);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
    });
  }
});

for (const address of PAGES) {
  test(`${address} can be read by everybody`, async ({ page }) => {
    await page.goto(address);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    const levels = await page
      .locator('main :is(h1, h2, h3, h4, h5, h6)')
      .evaluateAll((headings) => headings.map(({ tagName }) => Number(tagName[1])));
    // None is left out on the way down.
    expect(levels.filter((level, i) => level > (levels[i - 1] ?? 0) + 1)).toEqual([]);
    // Says what it shows, or that it shows nothing of importance.
    await expect(page.locator('img:not([alt])')).toHaveCount(0);
    // So that nothing jumps when it arrives.
    await expect(page.locator('main :is(img, video, iframe):not([width][height])')).toHaveCount(0);

    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'Skip to the content' });
    await expect(skip).toBeFocused();
    await expect(skip).toBeInViewport({ ratio: 1 });
  });
}

// The old docs had many more, see docs.spec.ts.
for (const [address, name] of [
  ['/#contact', 'About'],
  ['/#try', 'Try it out.'],
] as const) {
  test(`the old address ${address} still leads to "${name}"`, async ({ page }) => {
    // Playwright takes pictures from the start, for which Firefox goes there before the page has its styles.
    await page.goto('/');
    await page.goto(address);
    await expect(page.getByRole('heading', { name, exact: true })).toBeInViewport({ ratio: 1 });
  });
}

test('the footer has the copyright and links with icons, on every page', async ({ page }) => {
  for (const address of PAGES) {
    await page.goto(address);
    const footer = page.getByRole('contentinfo');
    await expect(footer).toHaveText(`©2016–${new Date().getFullYear()} Sliceform Studio · Licenses`);
    const links = footer.getByRole('link');
    await expect(links).toHaveCount(4);
    for (const [name, href] of [
      ['GitHub', 'https://github.com/yqlu/sliceformstudio'],
      ['Facebook', 'https://www.facebook.com/sliceformstudio'],
      ['Instagram', 'https://www.instagram.com/sliceformstudio'],
    ] as const) {
      const link = footer.getByRole('link', { name, exact: true });
      await expect(link).toHaveAttribute('href', href);
      await expect(link.locator('svg')).toBeVisible();
    }
  }
});

test('the footer leads to the licenses of all packages that the site has code from', async ({ page }) => {
  await page.goto('/changelog.html');
  await page.getByRole('contentinfo').getByRole('link', { name: 'Licenses' }).click();
  await expect(page).toHaveURL('/licenses.txt');
  const text = page.locator('body');
  for (const name of ['astro', 'clipper-lib', 'lucide-react', 'react-dom', 'tailwindcss', 'vite'])
    await expect(text).toContainText(new RegExp(`^${name} \\d`, 'm'));
  await expect(text).toContainText('Claudéric Demers');
});
