import type { Page } from '@playwright/test';
import { openSaved } from '../support/savedFile.ts';
import type { EditorPage } from './support/editorPage.ts';
import { downloadBy } from './support/files.ts';
import { MotifPanel } from './support/motifPanel.ts';
import { expect, test } from './support/test.ts';

/** A star in the first tile that nobody has applied yet. */
async function starIn(editor: EditorPage, angle: number): Promise<MotifPanel> {
  await editor.open('girih_ii');
  const panel = new MotifPanel(editor);
  await panel.open(0);
  await panel.motif('Star').click();
  await panel.type('Angle', angle);
  return panel;
}
const save = (page: Page) => downloadBy(page, () => page.keyboard.press('Control+s'));
const keptDesign = (page: Page) => page.getByRole('dialog').getByRole('button', { name: /^girih_ii/ });

test('a motif that wasn’t applied is still there after a reload', async ({ editor, page }) => {
  await starIn(editor, 37);
  await page.goto('app.html');
  await page.getByRole('button', { name: /^girih_ii/ }).click();
  const { text } = await save(page);
  expect(openSaved(text).palette[0]?.motif).toMatchObject({ kind: 'star', angle: 37 });
});

test('New keeps a motif that wasn’t applied', async ({ editor, page }) => {
  await starIn(editor, 37);
  await editor.button('New').click();
  await editor.button('Start with an empty canvas').click();
  await expect(editor.notice).toContainText('You can find the previous “girih_ii”');
  await page.keyboard.press('Control+o');
  await keptDesign(page).click();
  const panel = new MotifPanel(editor);
  await panel.open(0);
  await expect(panel.motif('Star')).toBeChecked();
  await expect(panel.field('Angle')).toHaveValue('37');
});

test('saving applies a motif, also one whose value was only typed', async ({ editor, page }) => {
  const panel = await starIn(editor, 37);
  await panel.field('Angle').fill('38');
  const { text } = await save(page);
  expect(openSaved(text).palette[0]?.motif).toMatchObject({ kind: 'star', angle: 38 });
  await expect(editor.notice).toContainText('Saved as “girih_ii.slfm”.');
});

test('saving applies the motif that a tile starts with, or says that it is left out', async ({
  editor,
  page,
}) => {
  await editor.open();
  await editor.palette.getByRole('button', { name: 'Add tile' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add tile' });
  await dialog.getByRole('button', { name: 'Add tile' }).click();
  const panel = new MotifPanel(editor);
  await panel.open(0);
  await expect(editor.palette.getByRole('button', { name: 'Hexagon, Star' })).toBeVisible();
  const { text } = await save(page);
  expect(openSaved(text).palette[0]?.motif.kind).toBe('star');
  await expect(editor.notice).toContainText('Saved as “untitled.slfm”.');
  await page.keyboard.press('Escape');
  await expect(panel.region).toBeHidden();
  await expect(editor.palette.getByRole('button', { name: 'Hexagon, Star' })).toBeVisible();

  await editor.palette.getByRole('button', { name: 'Add tile' }).click();
  await dialog.getByRole('tab', { name: 'Sides and angles' }).click();
  await dialog.getByRole('button', { name: 'Arrow' }).click();
  await dialog.getByRole('button', { name: 'Add tile' }).click();
  await panel.open(1);
  await expect(panel.apply).toBeDisabled();
  const again = await save(page);
  expect(openSaved(again.text).palette[1]?.motif.kind).toBe('none');
  await expect(editor.notice).toContainText('but without the motif you are changing');
});

test('saving leaves out a motif that can’t be applied, and says so', async ({ editor, page }) => {
  await editor.open('girih_ii');
  const panel = new MotifPanel(editor);
  await panel.open(0);
  await panel.motif('Custom').click();
  await panel.region.getByRole('radio', { name: 'Not mirrored' }).click();
  await panel.nudge('Control handle 1', [0, 90]);
  await expect(panel.apply).toBeDisabled();
  const { text } = await save(page);
  expect(openSaved(text).palette[0]?.motif.kind).not.toBe('custom');
  await expect(editor.notice).toContainText('but without the motif you are changing');
  await expect(page.getByText('Saved in this browser', { exact: true })).toBeVisible();
  await expect(panel.motif('Custom')).toBeChecked();
});

test('a new tile comes into view in a long palette', async ({ editor, page }) => {
  await page.setViewportSize({ width: 1280, height: 500 });
  await editor.open('girih_ii');
  await editor.button('Add tile').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Add tile' }).click();
  await expect(editor.palette.getByRole('listitem').last()).toBeInViewport({ ratio: 0.9 });
});
