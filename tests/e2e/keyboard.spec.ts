import { expect, test } from './support/test.ts';

test('the keyboard reaches everything, and shows where it is', async ({ editor, page }) => {
  await editor.open('girih_ii');
  const reached: string[] = [];
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press('Tab');
    const focused = await page.evaluate(() => {
      const element = document.activeElement;
      if (!element || element === document.body) return null;
      const { outlineStyle, outlineWidth } = getComputedStyle(element);
      const name = element.getAttribute('aria-label') ?? element.textContent ?? '';
      return {
        name: name.trim(),
        isVisible: outlineStyle !== 'none' && Number.parseFloat(outlineWidth) >= 2,
      };
    });
    if (!focused) break;
    expect(focused.name, `name of stop ${i}`).not.toBe('');
    expect(focused.isVisible, `focus on ${focused.name}`).toBe(true);
    reached.push(focused.name);
  }
  // A button that can't do anything now is left out.
  expect(reached.slice(0, 16)).toEqual([
    'Sliceform Studio',
    'New',
    'Open',
    'Save',
    'More ways to save',
    'Undo',
    'Redo',
    'Tiles',
    'Strips',
    '3D',
    'Name of the design',
    'Gallery',
    'Tutorial',
    'Docs',
    'More options',
    'Add tile',
  ]);
  expect(reached.filter((name) => name.startsWith('Edit the motif'))).toEqual([
    'Edit the motif of the decagon',
    'Edit the motif of the pentagon',
    'Edit the motif of the 4-sided tile',
    'Edit the motif of the 6-sided tile 1',
    'Edit the motif of the 6-sided tile 2',
  ]);
  expect(reached.slice(-5)).toEqual([
    'Canvas',
    'Zoom out',
    expect.stringMatching(/^\d+%\. Zoom to 100%$/),
    'Zoom in',
    'Zoom to fit',
  ]);
});

test('a dialog keeps the keyboard until it closes and then gives it back', async ({ editor, page }) => {
  await editor.open();
  await editor.palette.getByRole('button', { name: 'Add tile' }).focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Add tile' });
  await expect(dialog).toBeFocused();
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab');
    await expect(dialog.locator(':focus')).toHaveCount(1);
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(editor.palette.getByRole('button', { name: 'Add tile' })).toBeFocused();
});

test('Escape closes a dialog at once', async ({ editor, page }) => {
  await editor.open('girih_ii');
  for (const [button, title] of [
    ['New', 'New design'],
    ['Open', 'Open a design'],
    ['Add tile', 'Add tile'],
  ] as const) {
    await editor.button(button).focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: title });
    await expect(dialog).toBeVisible();
    // Enough for a tooltip, which would need an Escape of its own.
    await page.waitForTimeout(700);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(editor.button(button)).toBeFocused();
  }
});

test('a panel takes the keyboard and gives it back', async ({ editor, page }) => {
  await editor.open('girih_ii');
  const edit = editor.pencil(1);
  await edit.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('region', { name: 'Pentagon' })).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('region', { name: 'Pentagon' })).toBeHidden();
  await expect(edit).toBeFocused();
});

test('undo and redo have shortcuts, which wait while a dialog is open', async ({ editor, page }) => {
  await editor.open('girih_ii');
  const { middle } = await editor.tile(0);
  await editor.drag(middle, { x: middle.x + 80, y: middle.y });
  const isMoved = async () => Math.round((await editor.tile(0)).middle.x - middle.x);
  expect(await isMoved()).toBe(80);

  await editor.button('Add tile').click();
  const sides = page.getByRole('textbox', { name: 'Number of sides' });
  await sides.focus();
  await page.keyboard.press('Control+z');
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).focus();
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Escape');
  expect(await isMoved()).toBe(80);

  await page.keyboard.press('Control+z');
  expect(await isMoved()).toBe(0);
  await expect(editor.button('Undo')).toBeDisabled();
  await page.keyboard.press('Control+Shift+z');
  expect(await isMoved()).toBe(80);
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+y');
  expect(await isMoved()).toBe(80);
});

test('a menu can be used with the keyboard, and letters in it are no shortcuts', async ({ editor, page }) => {
  await editor.open('girih_ii');
  const zoom = await editor.zoom();
  await editor.button('More options').focus();
  await page.keyboard.press('Enter');
  const linking = page.getByRole('menuitemcheckbox', { name: 'Join edges without moving tiles' });
  await expect(linking).toHaveAttribute('aria-checked', 'false');
  await page.keyboard.press('1');
  await page.keyboard.press('Enter');
  await expect(linking).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Escape');
  await expect(editor.button('More options')).toBeFocused();
  expect(await editor.zoom()).toBe(zoom);
});
