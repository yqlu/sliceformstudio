import { expect, type Locator, type Page } from '@playwright/test';
import type { EditorPage } from './editorPage.ts';

export const nameField = (page: Page): Locator => page.getByRole('textbox', { name: 'Name of the design' });

/** Waits until the browser has stored the changes. */
export const isKept = (page: Page): Promise<void> =>
  expect(page.getByText('Saved in this browser', { exact: true })).toBeVisible();

/** "Save as" is in the menu beside "Save". */
export async function saveAs(editor: EditorPage): Promise<void> {
  await editor.button('More ways to save').click();
  await editor.page.getByRole('menuitem', { name: 'Save as' }).click();
}

/** Something to keep: moves the lowest group to the right, in px. */
export async function move(editor: EditorPage, x: number): Promise<void> {
  await expect.poll(async () => (await editor.groups()).length).toBeGreaterThan(0);
  const { middle } = await editor.tile(0);
  await editor.drag(middle, { x: middle.x + x, y: middle.y });
}
