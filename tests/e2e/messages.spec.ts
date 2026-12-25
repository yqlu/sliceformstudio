import { isKept, move, nameField } from './support/bar.ts';
import { expect, test } from './support/test.ts';

for (const [width, height] of [
  [1440, 900],
  [1024, 768],
  [885, 970],
  [768, 1024],
  [390, 844],
] as const) {
  test(`a message covers nothing beside the canvas at ${width} x ${height}`, async ({ editor, page }) => {
    await page.setViewportSize({ width, height });
    await editor.open('girih_ii');
    await page.keyboard.press('Control+s');
    const message = editor.notice.getByRole('dialog');
    await expect(message).toContainText('Saved as');
    // A trial click fails if something else is in front.
    await editor.button('Add tile').click({ trial: true });
    await editor.button('Edit motif').first().click();
    await page.getByRole('heading', { name: 'Decagon' }).click({ trial: true });
    await editor.button('Close').click({ trial: true });
    await page.keyboard.press('Control+s');
    await expect(message).toContainText('Saved as');
    await message.getByLabel('Close message').click({ trial: true });
    await editor.button('More options').click();
    for (const item of await page.getByRole('menuitem').all()) await item.click({ trial: true });
  });
}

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
  await expect(banner).not.toContainText('Kept');
  expect(await nameField(page).boundingBox()).toEqual(before);
});

test('a phone also shows whether changes are kept', async ({ editor, page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await editor.open('girih_ii');
  const banner = page.getByRole('banner');
  const before = await nameField(page).boundingBox();
  await move(editor, 30);
  await expect(banner.getByText('Not saved')).toBeInViewport({ ratio: 1 });
  // There is no room for "in this browser", but screen readers say it.
  await expect(banner.getByText('Kept in this browser', { exact: true })).toBeInViewport({ ratio: 1 });
  expect(await nameField(page).boundingBox()).toEqual(before);
});
