import { readFileSync } from 'node:fs';
import { BOTTOM, LEFT, RIGHT, squares, TOP } from './support/designs.ts';
import type { EditorPage, Place } from './support/editorPage.ts';
import { expect, test } from './support/test.ts';
import { at, detach, RED, shifted } from './support/tileParts.ts';

const SIZE = 4;
const GRID = squares(SIZE, SIZE);
const ROW = squares(3, 1);

const bar = (editor: EditorPage) => editor.page.getByRole('group', { name: 'Selection' });
/** The text of the bar is the button. */
const split = (editor: EditorPage) => bar(editor).getByRole('button', { name: /^Split into/ });
const sizes = async (editor: EditorPage) =>
  (await editor.groups()).map((tiles) => tiles.length).sort((a, b) => a - b);
/** The edge on the right of a square. */
const right = async (editor: EditorPage, column: number, row: number): Promise<Place> =>
  at((await editor.tile(0, row * SIZE + column)).edges, RIGHT);
/** How many edges are red, by whether they are solid or dashed. */
async function red(editor: EditorPage): Promise<{ readonly solid: number; readonly dashed: number }> {
  const all = await editor.canvas.locator('[data-group] > path').evaluateAll(
    (paths, color) =>
      paths.flatMap((path) => {
        const { stroke, strokeDasharray } = getComputedStyle(path);
        const edges = (path.getAttribute('d') ?? '').split('L').length - 1;
        return stroke === color ? [{ edges, isDashed: strokeDasharray !== 'none' }] : [];
      }),
    RED,
  );
  const count = (isDashed: boolean) =>
    all.reduce((sum, path) => sum + (path.isDashed === isDashed ? path.edges : 0), 0);
  return { solid: count(false), dashed: count(true) };
}
const middleOf = async (editor: EditorPage, column: number, row: number): Promise<Place> =>
  (await editor.tile(0, row * SIZE + column)).middle;
const click = (editor: EditorPage, { x, y }: Place) => editor.page.mouse.click(x, y);
/** Long enough that the next click isn't the second half of a double click. */
const pause = (editor: EditorPage) => editor.page.waitForTimeout(550);

test('a click on a joined edge selects it and suggests a cut, and the button makes it', async ({
  editor,
  page,
}) => {
  await editor.openText(GRID);
  const [first, second] = [await right(editor, 1, 2), await right(editor, 2, 0)];
  // It looks like that before the click as well.
  await page.mouse.move(first.x, first.y);
  await expect.poll(() => red(editor)).toEqual({ solid: 1, dashed: 3 });
  await expect(bar(editor)).toBeEmpty();
  await click(editor, first);
  await expect(bar(editor)).toContainText('Split into 8 and 8 tiles');
  expect(await red(editor)).toEqual({ solid: 1, dashed: 3 });
  expect(await sizes(editor)).toEqual([16]);
  await expect(editor.button('Undo')).toBeDisabled();

  await page.mouse.move(first.x + 20, first.y - 20);
  await expect(page.getByText('Click more edges to change where it is cut.')).toBeVisible();

  // Only what is picked is solid, and what is between is a suggestion like the rest.
  await page.mouse.move(second.x, second.y);
  await expect(page.getByText(/^A click makes it \d+ and \d+ tiles\.$/)).toBeVisible();
  await expect.poll(async () => (await red(editor)).solid).toBe(2);
  await click(editor, second);
  await expect(bar(editor)).toContainText(/Split into (9 and 7|10 and 6) tiles/);
  expect((await red(editor)).solid).toBe(2);
  expect(await sizes(editor)).toEqual([16]);

  await split(editor).click();
  await expect.poll(async () => (await sizes(editor)).length).toBe(2);
  await expect(bar(editor)).toBeEmpty();
  await editor.button('Undo').click();
  await expect.poll(() => sizes(editor)).toEqual([16]);
  await expect(editor.button('Undo')).toBeDisabled();
});

test('another click lets go of an edge, but a double click doesn’t', async ({ editor, page }) => {
  await editor.openText(GRID);
  const edge = await right(editor, 0, 1);
  await page.mouse.dblclick(edge.x, edge.y);
  await expect(bar(editor)).toContainText('Split into 12 and 4 tiles');
  await pause(editor);
  await click(editor, edge);
  await expect(bar(editor)).toBeEmpty();
  expect(await sizes(editor)).toEqual([16]);
  // Nothing is offered again before the mouse has been somewhere else.
  await expect.poll(() => red(editor)).toEqual({ solid: 0, dashed: 0 });
  await pause(editor);
  await click(editor, edge);
  await expect(bar(editor)).toContainText('12 and 4 tiles');
  await page.keyboard.press('Escape');
  await expect(bar(editor)).toBeEmpty();
});

test('a click on the last edge that the seam needs breaks it, in one step', async ({ editor, page }) => {
  await editor.openText(GRID);
  const [side, bottom] = [
    at((await editor.tile(0, 0)).edges, RIGHT),
    at((await editor.tile(0, 0)).edges, BOTTOM),
  ];
  await click(editor, side);
  await expect(bar(editor)).toContainText('12 and 4 tiles');
  await page.mouse.move(bottom.x, bottom.y);
  await expect.poll(() => red(editor)).toEqual({ solid: 2, dashed: 0 });
  await expect(page.getByText('A click takes these apart.')).toBeVisible();
  // The second half of a double click was meant for the same edge.
  await page.mouse.dblclick(bottom.x, bottom.y);
  await expect.poll(() => sizes(editor)).toEqual([1, 15]);
  await expect(bar(editor)).toBeEmpty();
  await editor.button('Undo').click();
  await expect.poll(() => sizes(editor)).toEqual([16]);
  await expect(editor.button('Undo')).toBeDisabled();
});

test('letting go of an edge breaks nothing, although the others are a whole seam', async ({ editor }) => {
  await editor.openText(GRID);
  const [side, bottom] = [
    at((await editor.tile(0, 0)).edges, RIGHT),
    at((await editor.tile(0, 0)).edges, BOTTOM),
  ];
  const other = await right(editor, 2, 3);
  for (const edge of [side, other, bottom]) await click(editor, edge);
  expect(await sizes(editor)).toEqual([16]);
  await click(editor, other);
  await expect(bar(editor)).toContainText('Split into 15 and 1 tiles');
  expect(await sizes(editor)).toEqual([16]);
  await split(editor).click();
  await expect.poll(() => sizes(editor)).toEqual([1, 15]);
});

test('a loop closes by itself around a bow tie, and a button opens it again', async ({ editor }) => {
  await editor.openText(readFileSync('static/slfm_files/starter/812filler.slfm', 'utf8'));
  const bowTie = (await editor.groups()).flat().find(({ vertices }) => vertices.length === 6);
  if (!bowTie) throw new Error('There is no bow tie');
  for (const edge of bowTie.edges.slice(0, 3)) await click(editor, edge);
  await expect(bar(editor)).toContainText('Split into 12 and 1 tiles');
  expect(await red(editor)).toEqual({ solid: 3, dashed: 3 });
  await editor.button('Run to the outline').click();
  await expect(bar(editor)).not.toContainText('12 and 1 tiles');
  await editor.button('Close the loop').click();
  await expect(bar(editor)).toContainText('12 and 1 tiles');
  await split(editor).click();
  await expect.poll(() => sizes(editor)).toEqual([1, 12]);
});

test('a loop can also be closed where the app wouldn’t', async ({ editor }) => {
  await editor.openText(GRID);
  // Around the four tiles in the middle, but for two edges. The outline is as near.
  const tiles = (await editor.groups())[0] ?? [];
  for (const [column, row, edge] of [
    ...[[1, 1, TOP] as const, [2, 1, TOP] as const, [2, 1, RIGHT] as const],
    ...[[2, 2, RIGHT] as const, [2, 2, BOTTOM] as const, [1, 2, BOTTOM] as const],
  ])
    await click(editor, at(at(tiles, row * SIZE + column).edges, edge));
  await expect(bar(editor)).not.toContainText('12 and 4 tiles');
  await editor.button('Close the loop').click();
  await expect(bar(editor)).toContainText('Split into 12 and 4 tiles');
  expect(await red(editor)).toEqual({ solid: 6, dashed: 2 });
});

test('“Detach this tile” takes off the tile that was clicked', async ({ editor }) => {
  await editor.openText(GRID);
  await detach(editor, await editor.tile(0, SIZE + 1));
  await expect.poll(() => sizes(editor)).toEqual([1, 15]);
  await editor.button('Undo').click();
  await expect.poll(() => sizes(editor)).toEqual([16]);
});

test('if there is only one way to take tiles apart, a click does it at once', async ({ editor, page }) => {
  await editor.openText(ROW);
  const edge = await right(editor, 1, 0);
  await page.mouse.move(edge.x, edge.y);
  await expect.poll(() => red(editor)).toEqual({ solid: 1, dashed: 0 });
  await click(editor, edge);
  await expect.poll(() => sizes(editor)).toEqual([1, 2]);
  await expect(bar(editor)).toBeEmpty();
});

test('the group can be moved while a seam is picked, and a click on something else ends that', async ({
  editor,
}) => {
  await editor.openText(GRID);
  await click(editor, await right(editor, 1, 1));
  await expect(bar(editor)).toContainText('8 and 8 tiles');
  const middle = await middleOf(editor, 1, 1);
  await editor.drag(middle, shifted(middle, { x: 40, y: 10 }));
  await expect(bar(editor)).toContainText('8 and 8 tiles');
  const { left, top } = await editor.bounds();
  const beside = { x: left - 20, y: top + 10 };
  await editor.page.mouse.move(beside.x, beside.y);
  await expect.poll(() => red(editor)).toEqual({ solid: 1, dashed: 3 });
  await click(editor, beside);
  await expect(bar(editor)).toBeEmpty();
});

test('the keyboard picks edges, moves them, and splits the group', async ({ editor, page }) => {
  await editor.openText(GRID);
  await editor.canvas.focus();
  await page.keyboard.press('g');
  await page.keyboard.press('b');
  await expect(split(editor)).toBeVisible();
  const text = await split(editor).textContent();
  await page.keyboard.press('ArrowRight');
  await expect(split(editor)).not.toHaveText(text ?? '');
  await page.keyboard.press('b');
  await expect.poll(async () => (await red(editor)).solid).toBe(2);
  await page.keyboard.press('Backspace');
  await expect.poll(async () => (await red(editor)).solid).toBe(1);
  // Without the last one, it is about the group again.
  await page.keyboard.press('Backspace');
  await expect(bar(editor)).toContainText('Group of 16 tiles');
  await page.keyboard.press('b');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await sizes(editor)).length).toBe(2);
});

test('keys change the marks too, while the mouse rests on the next edge', async ({ editor, page }) => {
  await editor.openText(GRID);
  const [first, second] = [await right(editor, 1, 2), await right(editor, 2, 0)];
  await click(editor, first);
  await page.mouse.move(second.x, second.y);
  await expect.poll(async () => (await red(editor)).solid).toBe(2);
  await page.keyboard.press('Escape');
  await expect(bar(editor)).toBeEmpty();
  await expect.poll(() => red(editor)).toEqual({ solid: 0, dashed: 0 });

  // What the keyboard picks isn't mixed up with what is under the mouse.
  await page.keyboard.press('g');
  await page.keyboard.press('b');
  await expect.poll(async () => (await red(editor)).solid).toBe(1);
  await page.keyboard.press('b');
  await expect.poll(async () => (await red(editor)).solid).toBe(2);
  // Once the mouse moves, it says again what a click would do.
  await page.mouse.move(second.x + 1, second.y);
  await expect.poll(async () => (await red(editor)).solid).not.toBe(2);
});

test('a double click on the last edge does nothing to a tile that comes to lie under the mouse', async ({
  editor,
  page,
}) => {
  await editor.openText(squares(5, 5));
  const { edges } = await editor.tile(0, 12);
  for (const edge of [LEFT, TOP, BOTTOM]) await click(editor, at(edges, edge));
  const last = at(edges, RIGHT);
  await pause(editor);
  await page.mouse.dblclick(last.x, last.y);
  await expect.poll(() => sizes(editor)).toEqual([1, 24]);
  await page.waitForTimeout(200);
  await expect(bar(editor)).toBeEmpty();
  await expect(page.locator('aside')).toHaveCount(0);
  // A click of its own counts again.
  await pause(editor);
  await click(editor, last);
  await expect(bar(editor)).not.toBeEmpty();
});

test.describe('with a mouse and fingers', () => {
  test.skip(({ browserName }) => browserName === 'firefox', 'Playwright has no fingers there');
  test.use({ hasTouch: true });

  test('a finger doesn’t see what the mouse would pick where it rests', async ({ editor, page }) => {
    await editor.openText(GRID);
    const [first, second] = [await right(editor, 1, 2), await right(editor, 2, 0)];
    await page.mouse.move(second.x, second.y);
    await expect.poll(async () => (await red(editor)).solid).toBe(1);
    await page.touchscreen.tap(first.x, first.y);
    await expect(split(editor)).toHaveText('Split into 8 and 8 tiles');
    await expect.poll(() => red(editor)).toEqual({ solid: 1, dashed: 3 });
  });
});

test.describe('with fingers', () => {
  test.skip(({ browserName }) => browserName === 'firefox', 'Playwright has no fingers there');
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('taps do what clicks do', async ({ editor, page }) => {
    await editor.openText(GRID);
    const tap = ({ x, y }: Place) => page.touchscreen.tap(x, y);
    await tap(await right(editor, 1, 2));
    await expect(bar(editor)).toContainText('8 and 8 tiles');
    expect(await sizes(editor)).toEqual([16]);
    await split(editor).tap();
    await expect.poll(() => sizes(editor)).toEqual([8, 8]);
    await expect(bar(editor)).toBeEmpty();
  });
});
