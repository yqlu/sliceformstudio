import { edgeIndex, tileId } from '../../src/core/brand.ts';
import type { Command } from '../../src/core/commands/command.ts';
import { designText, place, SQUARE } from './support/designs.ts';
import type { EditorPage, Place } from './support/editorPage.ts';
import { expect, test } from './support/test.ts';
import { at, marks, RED, shifted } from './support/tileParts.ts';

const SIZE = 4;
/** Edges of a square that isn't turned. */
const [BOTTOM, LEFT, TOP, RIGHT] = [0, 1, 2, 3];
/** 4 rows of 4 squares, from the upper left. */
const GRID = designText(
  [SQUARE],
  place(SQUARE, 0, 0),
  ...Array.from({ length: SIZE * SIZE - 1 }, (_, i): Command => {
    const isFirst = (i + 1) % SIZE === 0;
    const onto = isFirst ? i + 1 - SIZE : i;
    return {
      kind: 'joinEdges',
      fixed: { tile: tileId(`made${2 * onto}`), edge: edgeIndex(isFirst ? BOTTOM : RIGHT, 4) },
      moving: { def: SQUARE.id, edge: edgeIndex(isFirst ? TOP : LEFT, 4) },
    };
  }),
);

const bar = (editor: EditorPage) => editor.page.getByRole('group', { name: 'Selection' });
const sizes = async (editor: EditorPage) =>
  (await editor.groups()).map((tiles) => tiles.length).sort((a, b) => a - b);
/** The edge on the right of a square. */
const right = async (editor: EditorPage, column: number, row: number): Promise<Place> =>
  at((await editor.tile(0, row * SIZE + column)).edges, RIGHT);
/** How many edges are red, and how many of those are dashed. */
async function red(editor: EditorPage): Promise<readonly [all: number, dashed: number]> {
  const all = (await marks(editor)).filter(({ color }) => color === RED).flatMap(({ edges }) => edges);
  const dashed = await editor.canvas
    .locator('[data-group] > path')
    .evaluateAll((paths) =>
      paths
        .filter(
          (path) =>
            getComputedStyle(path).strokeDasharray !== 'none' && getComputedStyle(path).stroke !== 'none',
        )
        .map((path) => (path.getAttribute('d') ?? '').split('L').length - 1),
    );
  return [all.length, dashed.reduce((sum, edges) => sum + edges, 0)];
}

test('clicks with Shift pick a seam, and the button breaks it in one step', async ({ editor, page }) => {
  await editor.openText(GRID);
  const [first, second] = [await right(editor, 1, 2), await right(editor, 2, 0)];
  await page.mouse.move(first.x, first.y);
  // What a click without Shift detaches.
  await expect.poll(async () => (await red(editor))[1]).toBe(0);
  await expect.poll(async () => (await red(editor))[0]).toBeGreaterThan(0);
  // Without moving the mouse.
  await page.keyboard.down('Shift');
  await expect.poll(() => red(editor)).toEqual([4, 4]);
  await page.mouse.click(first.x, first.y);
  await expect(bar(editor)).toContainText('Splits the group into 8 and 8 tiles');
  await page.keyboard.up('Shift');
  expect(await sizes(editor)).toEqual([16]);

  // From now on it takes no Shift. Another edge moves the upper end over by one.
  await page.mouse.move(second.x, second.y);
  await expect.poll(async () => (await red(editor))[1]).toBeGreaterThan(0);
  await page.mouse.click(second.x, second.y);
  await expect(bar(editor)).toContainText(/Splits the group into (9 and 7|10 and 6) tiles/);
  expect(await sizes(editor)).toEqual([16]);
  await expect(editor.button('Undo')).toBeDisabled();

  await editor.button('Break').click();
  await expect.poll(async () => (await sizes(editor)).length).toBe(2);
  await expect(bar(editor)).toBeEmpty();
  await editor.button('Undo').click();
  await expect.poll(() => sizes(editor)).toEqual([16]);
  await expect(editor.button('Undo')).toBeDisabled();
});

test('another click lets go of an edge, and a double click picks it only once', async ({ editor, page }) => {
  await editor.openText(GRID);
  const edge = await right(editor, 0, 1);
  await editor.canvas.focus();
  await page.mouse.dblclick(edge.x, edge.y, { delay: 20 });
  // That broke a tile off, as without a seam, so this is still so.
  await expect.poll(async () => (await sizes(editor)).length).toBe(2);
  await editor.button('Undo').click();
  await expect.poll(() => sizes(editor)).toEqual([16]);

  // Right after that.
  await page.keyboard.down('Shift');
  await page.mouse.dblclick(edge.x, edge.y);
  await page.keyboard.up('Shift');
  await expect(bar(editor)).toContainText('Splits the group into 12 and 4 tiles');
  // Not as the third click of the two.
  await page.waitForTimeout(550);
  await page.mouse.click(edge.x, edge.y);
  await expect(bar(editor)).toContainText('Pick joined edges for the seam to run through');
  await expect(editor.button('Break')).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(bar(editor)).toBeEmpty();
});

test('the button for a group begins a seam without Shift, and the group can be moved meanwhile', async ({
  editor,
  page,
}) => {
  await editor.openText(GRID);
  const { middle } = await editor.tile(0, 5);
  await page.mouse.click(middle.x, middle.y);
  await editor.button('Break along a seam').click();
  await expect(bar(editor)).toContainText('Pick joined edges for the seam to run through');
  const edge = await right(editor, 1, 1);
  await page.mouse.click(edge.x, edge.y);
  await expect(bar(editor)).toContainText('8 and 8 tiles');
  await editor.drag(middle, shifted(middle, { x: 40, y: 10 }));
  await expect(bar(editor)).toContainText('8 and 8 tiles');
  await expect.poll(async () => (await red(editor))[0]).toBe(4);
  // On a tile, a click is about the group again.
  const now = (await editor.tile(0, 5)).middle;
  await page.waitForTimeout(550);
  await page.mouse.click(now.x, now.y);
  await expect(bar(editor)).toContainText('Group of 16 tiles');
});

test('the keyboard picks, moves and breaks a seam', async ({ editor, page }) => {
  await editor.openText(GRID);
  await editor.canvas.focus();
  await page.keyboard.press('g');
  await page.keyboard.press('b');
  await expect(bar(editor)).toContainText('Pick joined edges');
  await page.keyboard.press('ArrowRight');
  await expect(bar(editor)).toContainText('8 and 8 tiles');
  await page.keyboard.press('b');
  await page.keyboard.press('Backspace');
  await expect(bar(editor)).toContainText('8 and 8 tiles');
  await page.keyboard.press('Enter');
  await expect.poll(() => sizes(editor)).toEqual([8, 8]);
});

test.describe('with fingers', () => {
  test.skip(({ browserName }) => browserName === 'firefox', 'Playwright has no fingers there');
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('a touched edge can become a seam, and other taps go on with it', async ({ editor, page }) => {
    await editor.openText(GRID);
    const [first, second] = [await right(editor, 1, 2), await right(editor, 0, 0)];
    await page.touchscreen.tap(first.x, first.y);
    await expect(editor.button('Break this join')).toBeVisible();
    await editor.button('Break along a seam').tap();
    await expect(bar(editor)).toContainText('8 and 8 tiles');
    await page.touchscreen.tap(second.x, second.y);
    await expect(bar(editor)).not.toContainText('8 and 8 tiles');
    expect(await sizes(editor)).toEqual([16]);
    await editor.button('Break').tap();
    await expect.poll(async () => (await sizes(editor)).length).toBe(2);
  });
});
