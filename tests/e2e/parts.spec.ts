import type { Page } from '@playwright/test';
import { MotifPanel } from './support/motifPanel.ts';
import { expect, test } from './support/test.ts';

// The dialog for a new tile has a slider with a field next to it. The panel for motifs has more of them.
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

test('a number outside the range becomes the nearest one on Enter or when leaving', async ({ editor }) => {
  await editor.open('girih_ii');
  const panel = new MotifPanel(editor);
  await panel.open(0);
  const field = panel.field('Angle');
  await field.fill('100');
  await expect(field).toHaveValue('100');
  await field.press('Enter');
  await expect(field).toHaveValue('90');
  await expect(field).toBeFocused();
  await field.fill('1');
  await field.blur();
  await expect(field).toHaveValue('18');
  // Nothing at all is no number to change it to.
  await field.fill('');
  await field.blur();
  await expect(field).toHaveValue('18');
});

test('a number of sides that no tile can have stays there with an explanation, and adds no other tile', async ({
  editor,
  page,
}) => {
  const { dialog, field, slider, shows } = partsOf(page);
  const add = dialog.getByRole('button', { name: 'Add tile' });
  const explanation = dialog.getByText('Type a whole number from 3 to 18.');
  for (const text of ['24', '2', '7.5', 'x', '']) {
    await field.fill(text);
    if (text !== 'x') await expect(explanation).toBeHidden();
    // One goes on with the button, and the next with the keyboard.
    if (text.length > 1) await add.click();
    else await field.press('Enter');
    await expect(explanation).toBeVisible();
    await expect(field).toHaveAttribute('aria-invalid', 'true');
    await expect(field).toHaveValue(text);
    await expect(field).toBeFocused();
  }
  await field.fill('24');
  await field.blur();
  await expect(explanation).toBeVisible();
  await slider.press('ArrowRight');
  await expect(field).toHaveValue('7');
  await expect(explanation).toBeHidden();
  await shows('Heptagon');
  await field.fill('8');
  await field.press('Enter');
  await expect(dialog).toBeHidden();
  await expect(editor.palette.getByRole('listitem')).toHaveText(['OctagonNo motif']);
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
