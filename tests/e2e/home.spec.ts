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
/** Pieces whose names are on their photos. */
const PIECES = ['Strata (2016)', 'Fireworks (2016)', 'Iridescence (2011)'];
const PAPER = 'Two hands hold a round sliceform of red, purple and turquoise paper strips';
const IN_3D = 'The same sliceform, drawn in 3D from its design';
const FIRST_PHOTO = 'A sliceform of colored paper strips, seen from above';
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
  test(`the first screen has a whole piece, and nothing lies on it at ${width} × ${height}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const photo = await boxOf(page.getByAltText(FIRST_PHOTO));
    // Browsers round the edges of large pictures.
    expect(photo.x).toBeLessThanOrEqual(0.5);
    expect(photo.y).toBeLessThanOrEqual(48.5);
    const isUpright = height > width;
    if (!isUpright) expect(photo.x + photo.width).toBeGreaterThanOrEqual(width - 0.5);
    // Where the paper ends in the photos: Rampart at its lower edge, and Undergrowth at its right.
    const end = isUpright ? photo.y + 0.59 * photo.width : photo.x + (0.745 / 1.24) * photo.width;
    for (const part of [
      page.getByRole('heading', { level: 1 }),
      page.getByText('Design and create your own paper strip sliceforms.'),
      page.getByRole('link', { name: 'Get started' }).first(),
    ]) {
      await expect(part).toBeInViewport({ ratio: 1 });
      const { x, y } = await boxOf(part);
      expect(isUpright ? y : x).toBeGreaterThan(end);
    }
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
      page.getByText('Sliceform Studio is open source and freely available.'),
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

for (const [width, height] of [
  [360, 800],
  [430, 932],
  [820, 1180],
] as const) {
  test(`the first screen has no large empty places at ${width} × ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    const photo = await boxOf(page.getByAltText(FIRST_PHOTO));
    const title = await boxOf(page.getByRole('heading', { level: 1 }));
    const button = await boxOf(page.getByRole('link', { name: 'Get started' }).first());
    const end = await topOf(page.locator('main > section').nth(1));
    // Rampart ends at 59% of the width of its photo.
    expect(title.y - (photo.y + 0.59 * photo.width)).toBeLessThan(90);
    expect(end - (button.y + button.height)).toBeLessThan(90);
    await expect(page.getByRole('heading', { name: 'Use Sliceform Studio to...' })).toBeInViewport();
  });
}

test('photos stay where they are while the page moves over them', async ({ page }) => {
  await page.goto('/');
  for (const name of PIECES) {
    const opening = photoOf(page, name);
    const top = await topOf(opening);
    await scrollTo(page, top - 500);
    const [before, photo] = [await boxOf(opening), await boxOf(opening.locator('img'))];
    await scrollTo(page, top - 300);
    expect((await boxOf(opening)).y).toBeCloseTo(before.y - 200, 0);
    expect(await boxOf(opening.locator('img'))).toEqual(photo);
  }
});

test('photos fill their places on a phone, and move with the page', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/');
  for (const name of PIECES) {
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
  const opening = photoOf(page, 'Strata (2016)');
  await opening.scrollIntoViewIfNeeded();
  expect(await boxOf(opening.locator('img'))).toEqual(await boxOf(opening));
  // The last one begins where the part before it ends, also while that is still in view.
  const last = page.getByAltText(/^A spiral of orange and pink/).locator('..');
  const before = page.locator('#contact').locator('..');
  await scrollTo(page, (await topOf(page.locator('#try'))) - 300);
  const { y, height } = await boxOf(before);
  expect((await boxOf(last)).y).toBeCloseTo(y + height, 0);
});

for (const [width, height] of SIZES) {
  test(`names are on the photos at ${width} × ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    for (const name of PIECES) {
      const opening = photoOf(page, name);
      const text = opening.getByText(name.split(' ')[0] ?? '', { exact: true });
      // Some place of the page shows all of it.
      const top = await topOf(opening);
      const isShown = async () => {
        const [part, box] = [await boxOf(text), await boxOf(opening)];
        const isInside = part.x >= box.x && part.x + part.width <= box.x + box.width;
        return (
          isInside &&
          part.y >= Math.max(box.y, 48) &&
          part.y + part.height <= Math.min(box.y + box.height, height)
        );
      };
      const found: boolean[] = [];
      for (let y = top - height; y < top + height; y += 40) {
        await scrollTo(page, y);
        found.push(await isShown());
      }
      expect(found.filter(Boolean).length, name).toBeGreaterThan(3);
    }
  });
}

test('a photo with a name leads to its piece in the gallery', async ({ page }) => {
  await page.goto('/');
  await photoOf(page, 'Fireworks (2016)').click();
  await expect(page).toHaveURL(/\/gallery\.html#fireworks$/);
  await expect(page.getByRole('dialog')).toHaveAccessibleName('Fireworks (2016)');
});

test('the workflow shows the same part in all steps', async ({ page }) => {
  await page.goto('/');
  const steps = page.locator('ol img').filter({ visible: true });
  await expect(steps).toHaveCount(3);
  for (const step of await steps.all()) {
    await step.scrollIntoViewIfNeeded();
    await expect.poll(() => step.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  }
});

for (const [width, height] of SIZES) {
  test(`3D lies exactly on the photo of the paper, and fills its part of the page at ${width} × ${height}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    const [paper, drawn] = [await boxOf(page.getByAltText(PAPER)), await boxOf(page.getByAltText(IN_3D))];
    expect(drawn).toEqual(paper);
    expect(paper.width / paper.height).toBeCloseTo(4 / 3, 2);
    const part = await boxOf(page.locator('[data-pair]'));
    // Browsers round the edges of large pictures.
    expect(paper.x).toBeLessThanOrEqual(part.x + 0.5);
    expect(paper.y).toBeLessThanOrEqual(part.y + 0.5);
    expect(paper.x + paper.width).toBeGreaterThanOrEqual(part.x + part.width - 0.5);
    expect(paper.y + paper.height).toBeGreaterThanOrEqual(part.y + part.height - 0.5);
  });
}

test('the line between 3D and paper can be moved with keys and with a mouse', async ({ page }) => {
  await page.goto('/');
  const line = page.getByRole('slider', { name: 'How much of the picture is in 3D' });
  await line.scrollIntoViewIfNeeded();
  /** Of the width, where 3D ends. It is at the left. */
  const share = () =>
    page.getByAltText(IN_3D).evaluate((element) => {
      const { left, width, top, height } = element.getBoundingClientRect();
      const y = Math.max(top, 48) + height / 4;
      let x = 0;
      while (x < width && document.elementsFromPoint(left + x, y)[0] === element) x += 2;
      return x / width;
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

test('the line is where the knob is after the way back to the page', async ({ page, browserName }) => {
  test.skip(browserName === 'firefox', 'Playwright loses a page that Firefox takes out of its memory');
  await page.goto('/');
  const line = page.getByRole('slider');
  await line.focus();
  await page.keyboard.press('Home');
  await page.goto('/docs.html');
  await page.goBack();
  await expect(line).toHaveValue('0');
  const share = () =>
    page.locator('[data-pair]').evaluate((pair) => getComputedStyle(pair).getPropertyValue('--share'));
  await expect.poll(share).toBe('0');
});

test('the last button can be seen when it gets the keyboard, from either side', async ({ page }) => {
  await page.goto('/');
  const button = page.getByRole('link', { name: 'Get started' }).last();
  const before = photoOf(page, 'Iridescence (2011)');
  // So that the button is still covered.
  await scrollTo(page, (await topOf(before)) - 700);
  await before.getByRole('link').evaluate((link: HTMLElement) => link.focus({ preventScroll: true }));
  await page.keyboard.press('Tab');
  await expect(button).toBeFocused();
  await expect(button).toBeInViewport({ ratio: 1 });
  await expect.poll(() => isOnTop(button)).toBe(true);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(button).toBeFocused();
  await expect.poll(() => isOnTop(button)).toBe(true);
});

test('what a browser looks for at the end of the page isn’t covered', async ({ page }) => {
  await page.goto('/');
  const heading = page.getByRole('heading', { name: 'Try it out.' });
  await heading.evaluate((element) => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect.poll(() => isOnTop(heading)).toBe(true);
});

test.describe('without a script', () => {
  test.use({ javaScriptEnabled: false });

  test('half of the piece is paper, and nothing says that this can be changed', async ({
    page,
    browserName,
  }) => {
    test.skip(browserName === 'firefox', 'Style sheets there don’t hear that scripts are off');
    await page.goto('/');
    await expect(page.getByAltText(PAPER)).toBeVisible();
    await expect(page.getByRole('slider')).toBeHidden();
  });
});
