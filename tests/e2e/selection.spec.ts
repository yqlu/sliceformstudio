import { DECAGON, designText, place, SQUARE } from './support/designs.ts';
import type { EditorPage } from './support/editorPage.ts';
import { expect, test } from './support/test.ts';
import { card, drawnOn, far, shifted } from './support/tileParts.ts';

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

test('the pencil opens the motif of the tile that was clicked', async ({ editor, page }) => {
  await editor.openText(TWO);
  const { middle } = await editor.tileWith(10);
  await page.mouse.click(middle.x, middle.y);
  await bar(editor)
    .getByRole('button', { name: /^Edit the motif/ })
    .click();
  await expect(page.getByRole('region', { name: 'Decagon' })).toBeVisible();
});

test('a double click where the bar comes up does nothing to the tile that was clicked', async ({
  editor,
  page,
}) => {
  await editor.openText(TWO);
  const { middle } = await editor.tile(0);
  await page.mouse.click(middle.x, middle.y);
  const box = await bar(editor).getByRole('button', { name: 'Delete' }).boundingBox();
  if (!box) throw new Error('There is no button');
  const under = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await editor.drag(middle, under);
  await page.keyboard.press('Escape');
  await page.mouse.dblclick(under.x, under.y);
  await expect(bar(editor)).toContainText('Square');
  expect(await count(editor)).toBe(2);
  await page.waitForTimeout(500);
  await page.mouse.click(under.x, under.y);
  expect(await count(editor)).toBe(1);
});

test('holding the key down makes one copy', async ({ editor, page }) => {
  await editor.openText(TWO);
  const { middle } = await editor.tile(0);
  await page.mouse.click(middle.x, middle.y);
  for (let i = 0; i < 5; i++) await page.keyboard.down('d');
  await page.keyboard.up('d');
  expect(await count(editor)).toBe(3);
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
  await expect(bar(editor)).toContainText('Square');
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
});

test('nothing else can happen in the middle of a drag', async ({ editor, page }) => {
  await editor.openText(TWO);
  const { middle } = await editor.tileWith(4);
  const to = shifted(middle, { x: 60, y: -50 });
  await editor.drag(middle, to, {
    meanwhile: async () => {
      for (const key of ['n', 'Control+z', 'd', 'Delete']) await page.keyboard.press(key);
    },
  });
  expect(await count(editor)).toBe(2);
  expect(far((await editor.tileWith(4)).middle, to)).toBeLessThan(0.5);
  await page.keyboard.press('Control+z');
  await expect(editor.button('Undo')).toBeDisabled();
});

test('after a click on a button or a tile from the palette, the arrow keys move what is selected', async ({
  editor,
  page,
}) => {
  await editor.openText(TWO);
  const { x, y } = await editor.canvasBox();
  const to = { x: x + 150, y: y + 150 };
  await editor.drag((await drawnOn(card(editor, 'Square'))).middle, to);
  await page.keyboard.press('ArrowRight');
  expect(far((await editor.tile(2)).middle, shifted(to, { x: 10 }))).toBeLessThan(0.5);
  await bar(editor).getByRole('button', { name: 'Copy' }).click();
  const copy = (await editor.tile(3)).middle;
  await page.keyboard.press('ArrowDown');
  expect(far((await editor.tile(3)).middle, shifted(copy, { y: 10 }))).toBeLessThan(0.01);
});

test('the bar for the selection is complete beside an open panel, however wide the window is', async ({
  editor,
  page,
}) => {
  await editor.open('girih_ii');
  await card(editor, 'Decagon').press('Space');
  await editor.pencil(0).click();
  const label = bar(editor).getByText('Decagon in the palette');
  for (const width of [768, 840, 1023, 1100]) {
    await page.setViewportSize({ width, height: 800 });
    const canvas = await editor.canvasBox();
    const box = await bar(editor).boundingBox();
    expect(box?.x).toBeGreaterThan(canvas.x);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThan(canvas.x + canvas.width);
    expect(await label.evaluate((text) => text.scrollWidth - text.clientWidth), `at ${width} px`).toBe(0);
    // Nothing lies over it.
    await label.click({ trial: true });
    await bar(editor).getByRole('button', { name: 'Add to canvas' }).click({ trial: true });
  }
});
