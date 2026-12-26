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

test('the old address of the newsletter form leads to it on every page', async ({ page }) => {
  for (const address of PAGES) {
    await page.goto(`${address}#mc_embed_signup`);
    await expect(page.locator('form')).toHaveId('mc_embed_signup');
    await expect(page.getByRole('button', { name: 'Subscribe' })).toBeInViewport({ ratio: 1 });
  }
});

test('the newsletter form sends what the old one did, to the same place', async ({ page }) => {
  await page.goto('/');
  const form = page.locator('form');
  await expect(form).toHaveAttribute(
    'action',
    'https://sliceformstudio.us12.list-manage.com/subscribe/post?u=f8bb95640de1a1574e2dfb079&id=0c1e80d3f6',
  );
  await expect(form).toHaveAttribute('method', 'post');
  await page.getByRole('textbox', { name: 'Subscribe to the mailing list:' }).fill('someone@example.com');
  // Never sends it.
  const sent = await form.evaluate((element) => {
    if (!(element instanceof HTMLFormElement)) throw new Error('Not a form');
    return [...new FormData(element, element.querySelector('button'))];
  });
  expect(sent).toEqual([
    ['EMAIL', 'someone@example.com'],
    ['subscribe', 'Subscribe'],
    ['b_f8bb95640de1a1574e2dfb079_0c1e80d3f6', ''],
  ]);
});
