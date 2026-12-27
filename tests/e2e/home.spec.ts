import type { Locator, Page } from '@playwright/test';
import { expect, test } from './support/test.ts';

const SIZES = [
  [1440, 900],
  [1024, 768],
  [768, 1024],
  [667, 375],
  [375, 667],
] as const;

const boxOf = async (part: Locator) => {
  const box = await part.boundingBox();
  if (!box) throw new Error('It is not on the screen');
  return box;
};
const photoOf = (page: Page, name: string) =>
  page.getByRole('figure').filter({ has: page.getByRole('link', { name, exact: true }) });
/** By the wheel's way, without its motion. */
const scrollTo = (page: Page, y: number) =>
  page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), y);
const topOf = (part: Locator) =>
  part.evaluate((element) => element.getBoundingClientRect().top + window.scrollY);
/** Whether a click in its middle reaches it. */
const isOnTop = (part: Locator) =>
  part.evaluate((element) => {
    const { x, y, width, height } = element.getBoundingClientRect();
    return element.contains(document.elementFromPoint(x + width / 2, y + height / 2));
  });

for (const [width, height] of SIZES) {
  test(`the first screen is one photo with everything in view at ${width} × ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const photo = await boxOf(page.getByAltText(/^A round sliceform of green and blue/));
    // Browsers round the edges of large pictures.
    const right = (await page.evaluate(() => document.body.clientWidth)) - 0.5;
    expect(photo.x).toBeLessThanOrEqual(0.5);
    expect(photo.x + photo.width).toBeGreaterThanOrEqual(right);
    expect(photo.y).toBeLessThanOrEqual(56);
    expect(photo.y + photo.height).toBeGreaterThanOrEqual(height - 1);
    for (const part of [
      page.getByRole('heading', { level: 1 }),
      page.getByText('Design and create your own paper strip sliceforms.'),
      page.getByRole('link', { name: 'Get started' }).first(),
    ])
      await expect(part).toBeInViewport({ ratio: 1 });
  });

  test(`"Try it out." is in the opening of the last photo at ${width} × ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await page.goto('/#try');
    const photo = await boxOf(page.getByAltText(/^A spiral of orange and pink/));
    // The opening is an ellipse in the photo. Its middle, and half of what is free of paper across and down.
    const middle = { x: photo.x + 0.311 * photo.width, y: photo.y + 0.393 * photo.width };
    for (const part of [
      page.getByRole('heading', { name: 'Try it out.' }),
      page.getByText('Sliceform Studio is open source and available free of charge.'),
      page.getByRole('link', { name: 'Get started' }).last(),
    ]) {
      await expect(part).toBeInViewport({ ratio: 1 });
      expect(await isOnTop(part)).toBe(true);
      const box = await boxOf(part);
      expect(Math.abs(box.x + box.width / 2 - middle.x)).toBeLessThan(0.02 * photo.width);
      expect(Math.abs(box.y - middle.y)).toBeLessThan(0.12 * photo.width);
      expect(Math.abs(box.y + box.height - middle.y)).toBeLessThan(0.12 * photo.width);
    }
  });
}

test('photos stay where they are while the page moves over them', async ({ page }) => {
  await page.goto('/');
  for (const name of ['Strata', 'Cathedral', 'Iridescence']) {
    const opening = photoOf(page, name);
    const top = await topOf(opening);
    await scrollTo(page, top - 500);
    const [before, photo] = [await boxOf(opening), await boxOf(opening.locator('img'))];
    await scrollTo(page, top - 300);
    expect((await boxOf(opening)).y).toBeCloseTo(before.y - 200, 0);
    expect(await boxOf(opening.locator('img'))).toEqual(photo);
  }
});

test('photos are whole on a phone, and move with the page', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/');
  for (const name of ['Strata', 'Cathedral', 'Iridescence']) {
    const opening = photoOf(page, name);
    await scrollTo(page, (await topOf(opening)) - 100);
    const box = await boxOf(opening.locator('img'));
    expect(box).toEqual(await boxOf(opening));
    expect(box.width / box.height).toBeCloseTo(4 / 3, 1);
  }
});

test('photos move with the page if the system asks for less motion', async ({ page, browserName }) => {
  test.skip(browserName === 'firefox', 'Firefox can’t be told so');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const opening = photoOf(page, 'Strata');
  await opening.scrollIntoViewIfNeeded();
  expect(await boxOf(opening.locator('img'))).toEqual(await boxOf(opening));
  const last = page.getByAltText(/^A spiral of orange and pink/).locator('..');
  await scrollTo(page, (await topOf(last)) - 700);
  expect((await boxOf(last)).y).toBeCloseTo(700, 0);
});

test('names of pieces lead to them in the gallery', async ({ page }) => {
  await page.goto('/');
  await photoOf(page, 'Cathedral').getByRole('link').click();
  await expect(page).toHaveURL(/\/gallery\.html#cathedral$/);
  await expect(page.getByRole('dialog')).toHaveAccessibleName('Cathedral (2017)');
});

test('the line between paper and drawing can be moved with keys and with a mouse', async ({ page }) => {
  await page.goto('/');
  const line = page.getByRole('slider', { name: 'How much of the picture is paper' });
  const drawing = page.getByAltText('A drawing of the same strips, lying flat');
  await line.scrollIntoViewIfNeeded();
  /** Of the width, where the drawing begins. */
  const share = () =>
    drawing.evaluate((element) => {
      const probe = document.elementsFromPoint;
      const { left, width, top, height } = element.getBoundingClientRect();
      const y = top + height / 4;
      for (let x = 0; x < width; x += 2)
        if (probe.call(document, left + x, y)[0] === element) return x / width;
      return 1;
    });
  await expect.poll(share).toBeCloseTo(0.5, 1);
  await line.focus();
  await page.keyboard.press('End');
  await expect.poll(share).toBeGreaterThan(0.95);
  await page.keyboard.press('Home');
  await expect.poll(share).toBeLessThan(0.05);
  const { x, y, width, height } = await boxOf(line);
  await page.mouse.move(x + 24, y + height / 2);
  await page.mouse.down();
  await page.mouse.move(x + 0.7 * width, y + height / 2, { steps: 5 });
  await page.mouse.up();
  await expect.poll(share).toBeCloseTo(0.7, 1);
});

test('the last button can be seen when it gets the keyboard, from either side', async ({ page }) => {
  await page.goto('/');
  const button = page.getByRole('link', { name: 'Get started' }).last();
  await photoOf(page, 'Iridescence').getByRole('link').focus();
  await page.keyboard.press('Tab');
  await expect(button).toBeFocused();
  await expect(button).toBeInViewport({ ratio: 1 });
  await expect.poll(() => isOnTop(button)).toBe(true);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(button).toBeFocused();
  await expect.poll(() => isOnTop(button)).toBe(true);
});

test.describe('without a script', () => {
  test.use({ javaScriptEnabled: false });

  test('half of the strips are paper, and nothing says that this can be changed', async ({
    page,
    browserName,
  }) => {
    test.skip(browserName === 'firefox', 'Style sheets there don’t hear that scripts are off');
    await page.goto('/');
    await expect(page.getByAltText(/^Folded red, purple and blue/)).toBeVisible();
    await expect(page.getByRole('slider')).toBeHidden();
  });
});
