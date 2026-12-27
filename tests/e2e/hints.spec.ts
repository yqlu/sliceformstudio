import { DECAGON, designText, place, SQUARE, TRIANGLE } from './support/designs.ts';
import type { EditorPage } from './support/editorPage.ts';
import { expect, test } from './support/test.ts';
import { at, card } from './support/tileParts.ts';

const THREE = designText(
  [SQUARE, DECAGON, TRIANGLE],
  place(SQUARE, 0, 0),
  place(DECAGON, 260, 0),
  place(TRIANGLE, 0, 150),
);
const JOINING = 'Click on two tile edges to join them, or drag one edge onto the other.';
const bar = (editor: EditorPage) => editor.page.getByRole('group', { name: 'Selection' });

test('how tiles are joined is said once there are two, until the first join', async ({ editor, page }) => {
  await editor.openText(designText([SQUARE]));
  const hint = page.getByText(JOINING);
  const square = card(editor, 'Square');
  await square.press('Enter');
  await expect(card(editor, 'Square')).toBeVisible();
  await expect(hint).toBeHidden();
  await square.press('Enter');
  await expect(hint).toBeVisible();
  // It lies over the canvas, but not in the way.
  const { x, y, width, height } = (await hint.boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
  const isCanvas = ([left, top]: readonly number[]) =>
    document.elementFromPoint(left ?? 0, top ?? 0)?.closest('[data-canvas]') !== null;
  expect(await page.evaluate(isCanvas, [x + width / 2, y + height / 2])).toBe(true);
  const [one, other] = [await editor.tile(0), await editor.tile(1)];
  const [first, second] = [at(one.edges, 1), at(other.edges, 3)];
  await page.mouse.click(first.x, first.y);
  await expect(bar(editor)).toContainText('Pick one of the marked edges');
  await expect(hint).toBeHidden();
  await page.mouse.click(second.x, second.y);
  expect(await editor.groups()).toHaveLength(1);
  await square.press('Enter');
  expect(await editor.groups()).toHaveLength(2);
  await expect(hint).toBeHidden();
});

test('that is over too once two tiles are joined without moving them', async ({ editor, page }) => {
  await editor.openText(THREE);
  const hint = page.getByText(JOINING);
  await expect(hint).toBeVisible();
  await editor.button('More options').click();
  await page.getByRole('menuitemcheckbox', { name: 'Join edges without moving tiles' }).click();
  await page.keyboard.press('Escape');
  const [square, triangle] = [await editor.tileWith(4), await editor.tileWith(3)];
  for (const { x, y } of [at(square.edges, 1), at(triangle.edges, 0)]) await page.mouse.click(x, y);
  await expect(editor.button('Undo')).toBeEnabled();
  await expect(bar(editor)).toBeEmpty();
  await expect(hint).toBeHidden();
});

test('the keys for the canvas are shown to those who use the keyboard', async ({ editor, page }) => {
  await editor.openText(THREE);
  const keys = (text: string | RegExp) => page.locator('p[aria-hidden]').getByText(text);
  const { middle } = await editor.tile(0);
  await page.mouse.click(middle.x, middle.y);
  await expect(page.getByText(JOINING)).toBeVisible();
  await expect(keys(/R turns it/)).toBeHidden();
  await page.keyboard.press('Escape');
  await card(editor, 'Triangle').focus();
  // In the order on the screen: the pencil, the two tools at the bottom of the column, and then the canvas.
  await page.keyboard.press('Tab');
  for (const tool of ['Adjust lines', 'Crop']) {
    await page.keyboard.press('Tab');
    await expect(editor.button(tool)).toBeFocused();
  }
  await page.keyboard.press('Tab');
  await expect(editor.canvas).toBeFocused();
  await expect(keys(/^G selects a group/)).toBeVisible();
  await expect(page.getByText(JOINING)).toBeHidden();
  await page.keyboard.press('g');
  await expect(keys(/R turns it, E picks one of its edges/)).toBeVisible();
  await expect(keys(/T selects/)).toBeHidden();
  await page.keyboard.press('e');
  await expect(keys(/^The arrow keys go to the edges that it fits/)).toBeVisible();
});

test('the keys are not shown on a canvas that is too low for them', async ({ editor, page }) => {
  await editor.openText(THREE);
  await editor.canvas.focus();
  await page.keyboard.press('g');
  const keys = page.locator('p[aria-hidden]').getByText(/R turns it/);
  await expect(keys).toBeVisible();
  await page.setViewportSize({ width: 667, height: 375 });
  await expect(keys).toBeHidden();
  await expect(bar(editor).getByRole('button', { name: 'Turn right' })).toBeVisible();
  await page.setViewportSize({ width: 375, height: 667 });
  await expect(keys).toBeVisible();
});

test('a group is turned with a button too, which says the key', async ({ editor, page }) => {
  await editor.openText(THREE);
  const { middle, vertices } = await editor.tile(0);
  await page.mouse.click(middle.x, middle.y);
  const button = bar(editor).getByRole('button', { name: 'Turn right' });
  await button.hover();
  await expect(page.getByText('Turn rightR')).toBeVisible();
  for (let i = 0; i < 6; i++) await button.click();
  // By 90 degrees in all, so each corner is where the next one was.
  const turned = (await editor.tileWith(4)).vertices;
  expect(at(turned, 0).x).toBeCloseTo(at(vertices, 1).x, 1);
  expect(at(turned, 0).y).toBeCloseTo(at(vertices, 1).y, 1);
});

test.describe('screen readers', () => {
  const said = (editor: EditorPage) => editor.page.locator('p.sr-only[aria-live]');

  test('hear what the keys go to and what they do', async ({ editor, page }) => {
    await editor.openText(THREE);
    await editor.canvas.focus();
    for (const [key, text] of [
      ['g', 'Square, group 1 of 3'],
      ['g', 'Decagon, group 2 of 3'],
      ['e', 'Decagon, edge 1 of 10'],
      ['e', 'Decagon, edge 2 of 10'],
      ['Shift+E', 'Decagon, edge 1 of 10'],
      ['ArrowRight', 'Square, edge 1 of 7 that fit'],
      ['ArrowRight', 'Triangle, edge 2 of 7 that fit'],
      ['Escape', ''],
      ['g', 'Square, group 1 of 3'],
      ['r', 'Turned right'],
      ['ArrowUp', 'Moved up'],
      ['d', 'Copied'],
      ['d', 'Copied'],
      ['Backspace', 'Deleted'],
      ['Control+z', 'Undone'],
      ['Control+y', 'Redone'],
      ['n', 'Canvas cleared'],
    ] as const) {
      await page.keyboard.press(key);
      if (text) await expect(said(editor), key).toHaveText(text);
    }
    await card(editor, 'Decagon').press('Enter');
    await expect(said(editor)).toHaveText('Decagon added');
  });

  test('hear nothing while a key repeats', async ({ editor, page }) => {
    await page.clock.install();
    await editor.openText(THREE);
    await editor.canvas.focus();
    await page.keyboard.press('g');
    await expect(said(editor)).toHaveText('Square, group 1 of 3');
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press('ArrowRight');
      await expect(said(editor)).toHaveText('');
      await page.clock.runFor(200);
    }
    await expect(said(editor)).toHaveText('');
    await page.clock.runFor(200);
    await expect(said(editor)).toHaveText('Moved right');
  });
});
