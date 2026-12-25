import type { Page } from '@playwright/test';
import { expect, test } from './support/test.ts';

// The dialog for a new tile has a slider with a field next to it.
const partsOf = (page: Page) => {
  const dialog = page.getByRole('dialog', { name: 'Add tile' });
  return {
    dialog,
    field: dialog.getByRole('textbox', { name: 'Number of sides' }),
    slider: dialog.getByRole('slider', { name: 'Number of sides' }),
    shows: (name: string) => expect(dialog.getByRole('figure')).toHaveText(name),
  };
};

test.beforeEach(async ({ editor }) => {
  await editor.open();
  await editor.button('Add tile').click();
});

test('typing leaves the text alone and counts as soon as it can', async ({ page }) => {
  const { field, shows } = partsOf(page);
  await field.selectText();
  // Fewer sides than a tile can have, on the way to 12.
  await field.pressSequentially('1');
  await expect(field).toHaveValue('1');
  await shows('Hexagon');
  await field.pressSequentially('2');
  await expect(field).toHaveValue('12');
  await shows('Dodecagon');
});

test('a number outside the range becomes the nearest one on Enter or when leaving', async ({ page }) => {
  const { field, shows } = partsOf(page);
  await field.fill('40');
  await expect(field).toHaveValue('40');
  await field.press('Enter');
  await expect(field).toHaveValue('18');
  await expect(field).toBeFocused();
  await shows('18-gon');
  await field.fill('1');
  await field.blur();
  await expect(field).toHaveValue('3');
  await shows('Triangle');
});

test('leaving the field empty brings the last number back', async ({ page }) => {
  const { field, shows } = partsOf(page);
  await field.fill('');
  await field.blur();
  await expect(field).toHaveValue('6');
  await shows('Hexagon');
});

test('arrow keys go one step in the field and on the slider', async ({ page }) => {
  const { field, slider, shows } = partsOf(page);
  await field.press('ArrowUp');
  await shows('Heptagon');
  await field.press('ArrowDown');
  await field.press('ArrowDown');
  await shows('Pentagon');
  await slider.focus();
  await page.keyboard.press('ArrowRight');
  await expect(field).toHaveValue('6');
  await page.keyboard.press('End');
  await expect(field).toHaveValue('18');
  await page.keyboard.press('ArrowRight');
  await expect(field).toHaveValue('18');
});
