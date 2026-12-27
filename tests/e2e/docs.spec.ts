import { expect, type Page, test } from '@playwright/test';

/** The old docs had these, and links to them are out there. */
const OLD_ANCHORS = [
  ...['tileSelect', 'regularPoly', 'regularFiller', 'almostReg', 'quasiperiodic', 'customPalette'],
  ...[
    'tileAssembly',
    'canvasPop',
    'tileManip',
    'joinSep',
    'planar',
    'overlapping',
    'copyDel',
    'canvasControl',
  ],
  ...['patternDesign', 'basicMotifs', 'hankin', 'infer', 'customPat', 'customDof', 'customEdgeMap'],
  ...['customOffset', 'customSymmetry', 'customMultiple', 'cropping', 'optimization'],
  ...['specifyConstraints', 'constraintSatisfaction', 'stripTrace', 'traceRules', 'color', 'displayParam'],
  ...['export', 'exportImage', 'exportStrip', 'jsonStripGen', 'loadSave'],
];

const contents = (page: Page) => page.getByRole('navigation', { name: 'On this page' });
const marked = (page: Page) => contents(page).locator('[aria-current]');

test('all old anchors still lead to a heading, and no id is there twice', async ({ page }) => {
  await page.goto('/docs.html');
  const ids = await page
    .locator('main :is(h2, h3, h4)')
    .evaluateAll((headings) => headings.map(({ id }) => id));
  expect(ids).toEqual(expect.arrayContaining(OLD_ANCHORS));
  const all = await page.locator('[id]').evaluateAll((elements) => elements.map(({ id }) => id));
  expect(all.filter((id, i) => all.indexOf(id) !== i)).toEqual([]);
});

test('the contents name all chapters and sections, stay in view and mark where one is', async ({ page }) => {
  await page.goto('/docs.html');
  const headings = await page.locator('main :is(h2, h3)').allTextContents();
  expect(await contents(page).locator('a').allTextContents()).toEqual(headings);
  await expect(marked(page)).toHaveCount(0);

  // Playwright scrolls Firefox before it clicks, and then another place is marked.
  const click = (name: string) =>
    contents(page)
      .getByRole('link', { name })
      .evaluate((link) => link instanceof HTMLElement && link.click());
  await click('Pattern design');
  await expect(marked(page)).toHaveText(['Pattern design']);
  await click('Hankin ray motifs');
  await expect(marked(page)).toHaveText(['Hankin ray motifs']);
  await expect(marked(page)).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('heading', { name: 'Hankin ray motifs' })).toBeInViewport({ ratio: 1 });
  // Only this chapter shows its sections.
  await expect(contents(page).getByRole('link', { name: 'Undo and redo' })).toHaveCount(0);

  // It follows whoever reads on.
  await page.locator('#stripTrace').evaluate((heading) => heading.scrollIntoView());
  await expect(marked(page)).toHaveText(['Strip tracing']);
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await expect(marked(page)).toHaveText(['If you know the old version']);
});

test('a link to a section opens there', async ({ page }) => {
  await page.goto('/docs.html#cropping');
  await expect(page.getByRole('heading', { name: 'Cropping', exact: true })).toBeInViewport({ ratio: 1 });
  await expect(marked(page)).toHaveText(['Cropping']);
});

test('nothing jumps while the page opens', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium measures it');
  await page.goto('/docs.html');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const shift = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        let sum = 0;
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) if ('value' in entry) sum += Number(entry.value);
        }).observe({ type: 'layout-shift', buffered: true });
        setTimeout(() => resolve(sum), 500);
      }),
  );
  expect(shift).toBeLessThan(0.01);
});

test.describe('without a script', () => {
  test.use({ javaScriptEnabled: false });

  test('the contents show all sections', async ({ page, browserName }) => {
    test.skip(
      browserName !== 'chromium',
      'Playwright doesn’t tell styles in Firefox that there are no scripts',
    );
    await page.goto('/docs.html');
    await expect(contents(page).getByRole('link', { name: 'Undo and redo' })).toBeVisible();
    await expect(contents(page).getByRole('link', { name: 'Satisfying constraints' })).toBeVisible();
  });
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 375, height: 667 } });

  test('the contents are a menu, which goes away once it has done its work', async ({ page }) => {
    await page.goto('/docs.html#color');
    await expect(contents(page)).toBeHidden();
    const button = page.getByRole('button', { name: 'Contents' });
    await expect(button).toBeInViewport({ ratio: 1 });
    await button.click();
    await expect(marked(page)).toHaveText(['Color assignment']);
    await expect(marked(page)).toBeInViewport({ ratio: 0.9 });
    await contents(page).getByRole('link', { name: 'Load and save' }).click();
    await expect(contents(page)).toBeHidden();
    await expect(page.getByRole('heading', { name: 'Load and save' })).toBeInViewport({ ratio: 1 });
  });
});
