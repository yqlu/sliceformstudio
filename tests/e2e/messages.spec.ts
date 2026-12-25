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
