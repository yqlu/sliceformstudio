import { DECAGON, designText, place, SQUARE } from './support/designs.ts';
import type { EditorPage } from './support/editorPage.ts';
import { expect, test } from './support/test.ts';
import { at, card, far } from './support/tileParts.ts';

const TWO = designText([SQUARE, DECAGON], place(SQUARE, 0, 0, 20), place(DECAGON, 260, 40, 7));
const bar = (editor: EditorPage) => editor.page.getByRole('group', { name: 'Selection' });
const count = async (editor: EditorPage) => (await editor.groups()).length;

test('the selected group is copied and deleted, with keys and with buttons', async ({ editor, page }) => {
  await editor.openText(TWO);
  const { middle } = await editor.tile(0);
  const copy = () => page.keyboard.press('d');
  const remove = () => page.keyboard.press('Backspace');
  const press = (name: string) => bar(editor).getByRole('button', { name }).click();
  for (const [duplicate, erase] of [
    [copy, remove],
    [() => press('Copy'), () => press('Delete')],
  ] as const) {
    await page.mouse.click(middle.x, middle.y);
    await duplicate();
    expect(await count(editor)).toBe(3);
    // The copy is selected, so what comes next is about that one.
    await duplicate();
    expect(await count(editor)).toBe(4);
    expect(far((await editor.tile(2)).middle, (await editor.tile(3)).middle)).toBeGreaterThan(10);
    await erase();
    expect(await count(editor)).toBe(3);
    await expect(bar(editor)).toBeEmpty();
    await editor.button('Undo').click();
    await editor.button('Undo').click();
    await editor.button('Undo').click();
    await expect(editor.button('Undo')).toBeDisabled();
  }
});

test('without a selection, copy and delete do nothing', async ({ editor, page }) => {
  await editor.openText(TWO);
  await page.keyboard.press('d');
  await page.keyboard.press('Delete');
  expect(await count(editor)).toBe(2);
  await expect(editor.button('Undo')).toBeDisabled();
});

test('the canvas is cleared without a question, and undo brings everything back', async ({
  editor,
  page,
}) => {
  await editor.openText(TWO);
  await page.keyboard.press('n');
  expect(await count(editor)).toBe(0);
  await expect(card(editor, 'Square')).toBeVisible();
  await page.keyboard.press('Control+z');
  expect(await count(editor)).toBe(2);
  await editor.button('More options').click();
  await page.getByRole('menuitem', { name: 'Clear the canvas' }).click();
  expect(await count(editor)).toBe(0);
  await editor.button('More options').click();
  await expect(page.getByRole('menuitem', { name: 'Clear the canvas' })).toBeDisabled();
});

test('letters that someone types are no shortcuts', async ({ editor, page }) => {
  await editor.openText(TWO);
  const { middle } = await editor.tile(0);
  await page.mouse.click(middle.x, middle.y);
  await editor.button('Add tile').click();
  await page.getByRole('textbox', { name: 'Number of sides' }).focus();
  for (const key of ['d', 'n', 'Backspace']) await page.keyboard.press(key);
  await page.keyboard.press('Escape');
  expect(await count(editor)).toBe(2);
  await expect(bar(editor)).toContainText('1 tile');
});

test('an impatient user gets no stale selection and no error', async ({ editor, page }) => {
  await editor.open('girih_ii');
  const { middle } = await editor.tile(0);
  await page.mouse.click(middle.x, middle.y);
  for (const key of [
    'd',
    'd',
    'Control+z',
    'Backspace',
    'Control+z',
    'Control+z',
    'd',
    'n',
    'Backspace',
    'd',
  ]) {
    await page.keyboard.press(key);
  }
  expect(await count(editor)).toBe(0);
  await expect(bar(editor)).toBeEmpty();
  for (let i = 0; i < 4; i++) await page.keyboard.press('Control+z');
  expect((await editor.groups()).map((tiles) => tiles.length)).toEqual([101]);
  // In the middle of a drag, too.
  const edge = at((await editor.tile(0)).edges, 0);
  await editor.drag(middle, edge, { meanwhile: () => page.keyboard.press('n') });
  await editor.drag(middle, edge, { meanwhile: () => page.keyboard.press('Control+z') });
});
