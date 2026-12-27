import type { Page } from '@playwright/test';
import { expect, test } from './support/test.ts';

const CLICKABLE =
  'button, a[href], [role="button"], [role="tab"], [role="radio"], [role="switch"], [role="checkbox"], [role^="menuitem"]';

/** What can be clicked or not, with the cursor that it has. Palette tiles and strips can be dragged, which another cursor says. */
const cursorsOn = (page: Page) =>
  page.locator(CLICKABLE).evaluateAll((all) =>
    all
      .filter((one) => one.checkVisibility() && !one.closest('[data-canvas]'))
      .map((one) => ({
        name: one.getAttribute('aria-label') ?? one.textContent?.trim().slice(0, 30),
        isOff: one.matches(':disabled, [data-disabled], [aria-disabled="true"]'),
        cursor: getComputedStyle(one).cursor,
      })),
  );

async function expectHands(page: Page, atLeast: number): Promise<void> {
  const found = await cursorsOn(page);
  expect(found.length).toBeGreaterThan(atLeast);
  expect(found.filter(({ isOff, cursor }) => !isOff && !['pointer', 'grab'].includes(cursor))).toEqual([]);
  expect(found.filter(({ isOff, cursor }) => isOff && cursor === 'pointer')).toEqual([]);
}

test('all that can be clicked has the hand, and nothing that is off', async ({ editor, page }) => {
  await editor.open();
  await expect(page.getByRole('heading', { name: 'Start a design' })).toBeVisible();
  await expectHands(page, 25);

  await editor.open('festival');
  await expectHands(page, 12);
  await page.getByRole('button', { name: 'More options' }).click();
  await expect(page.getByRole('menu')).toBeVisible();
  await expectHands(page, 14);
  await page.keyboard.press('Escape');

  await page
    .getByRole('button', { name: /^Edit the motif of/ })
    .first()
    .click();
  await expect(page.getByRole('radio', { name: 'Star' })).toBeVisible();
  await expectHands(page, 18);

  await page.goto('app.html?template=festival_colored&strips=true');
  await expect(page.getByRole('region', { name: 'Colors' })).toBeVisible();
  await expectHands(page, 18);
});
