import { expect, test } from './support/test.ts';

// An option of the whole browser, so this has a file of its own. Playwright hides scroll bars otherwise.
test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } });

test('the gallery doesn’t move when a design opens and the scroll bar goes', async ({
  page,
  browserName,
}) => {
  test.skip(browserName === 'firefox', 'It has no scroll bar in tests');
  await page.goto('/gallery.html');
  const bar = () => page.evaluate(() => window.innerWidth - document.documentElement.clientWidth);
  expect(await bar()).toBeGreaterThan(0);
  const photo = page.getByRole('link', { name: /^Garden: / });
  await photo.scrollIntoViewIfNeeded();
  const before = await photo.boundingBox();
  await photo.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(await bar()).toBe(0);
  expect(await photo.boundingBox()).toEqual(before);
});
