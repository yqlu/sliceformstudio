import type { Locator } from '@playwright/test';
import { isKept, move, nameField } from './support/bar.ts';
import { expect, test } from './support/test.ts';

/** Whether two things on the screen share a place. */
async function overlap(one: Locator, other: Locator): Promise<boolean> {
  const [a, b] = [await one.boundingBox(), await other.boundingBox()];
  if (!a || !b) throw new Error('One of them is not on the screen');
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

for (const [width, height] of [
  [1440, 900],
  [1024, 768],
  [885, 970],
  [768, 1024],
  [667, 375],
  [390, 844],
] as const) {
  test(`a message covers nothing beside the canvas at ${width} x ${height}`, async ({ editor, page }) => {
    await page.setViewportSize({ width, height });
    await editor.open('girih_ii');
    const message = editor.notice.getByRole('dialog');
    await page.keyboard.press('Control+s');
    await expect(message).toContainText('Saved as');
    // On a phone, the switch between tiles and strips is right below the bar.
    expect(await overlap(message, page.getByRole('banner'))).toBe(false);
    expect(await overlap(message, editor.palette)).toBe(false);

    await editor.pencil(0).click();
    const panel = page.getByRole('region', { name: 'Decagon' });
    await expect(panel).toBeVisible();
    await page.keyboard.press('Control+s');
    await expect(message).toContainText('Saved as');
    expect(await overlap(message, panel)).toBe(false);
    expect(await overlap(message, editor.palette)).toBe(false);
  });
}

test('an open menu is in front of a message', async ({ editor, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await editor.open('girih_ii');
  await page.keyboard.press('Control+s');
  const message = editor.notice.getByRole('dialog');
  await expect(message).toContainText('Saved as');
  await editor.button('More options').click();
  const item = page.getByRole('menuitemcheckbox', { name: 'Join edges without moving tiles' });
  await expect(item).toBeVisible();
  expect(await overlap(message, item)).toBe(true);
  // Fails if something else would get the click. The message goes away by itself, but not that soon.
  await item.click({ trial: true, timeout: 1000 });
});

test('the name of the design stays where it is, whatever happens to the design', async ({ editor, page }) => {
  await editor.open('girih_ii');
  const banner = page.getByRole('banner');
  const before = await nameField(page).boundingBox();
  await move(editor, 60);
  await expect(banner).toContainText('Not saved');
  expect(await nameField(page).boundingBox()).toEqual(before);
  await isKept(page);
  expect(await nameField(page).boundingBox()).toEqual(before);
  await page.keyboard.press('Control+s');
  await expect(banner).not.toContainText('Saved');
  expect(await nameField(page).boundingBox()).toEqual(before);
});

for (const [width, height] of [
  [360, 740],
  [768, 1024],
  [1024, 768],
] as const) {
  test(`at ${width} x ${height}, the name keeps its room while the bar says that changes are kept`, async ({
    editor,
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await editor.open('girih_ii');
    const banner = page.getByRole('banner');
    const before = await nameField(page).boundingBox();
    await move(editor, 30);
    await expect(banner.getByText('Not saved')).toBeInViewport({ ratio: 1 });
    expect(await nameField(page).boundingBox()).toEqual(before);
    // Where there is no room for "in this browser", screen readers still say it.
    await expect(banner.getByText('Saved in this browser', { exact: true })).toBeInViewport({ ratio: 1 });
    expect(await nameField(page).boundingBox()).toEqual(before);
  });
}

test('shortcuts still work after a click on a message', async ({ editor, page }) => {
  await editor.open('girih_ii');
  await move(editor, 60);
  await page.keyboard.press('Control+s');
  const message = editor.notice.getByRole('dialog');
  await message.getByText('Saved as').click();
  await page.keyboard.press('Control+z');
  await expect(editor.button('Undo')).toHaveAttribute('aria-disabled', 'true');
});
