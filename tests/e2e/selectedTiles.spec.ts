import { readFileSync } from 'node:fs';
import { DECAGON, designText, place, SQUARE, squares } from './support/designs.ts';
import type { EditorPage, Place } from './support/editorPage.ts';
import { expect, test } from './support/test.ts';
import { at, far, marks, RED, shifted } from './support/tileParts.ts';

const SIZE = 4;
const GRID = squares(SIZE, SIZE);
const TWO = designText([SQUARE, DECAGON], place(SQUARE, 0, 0, 20), place(DECAGON, 260, 40, 7));

const bar = (editor: EditorPage) => editor.page.getByRole('group', { name: 'Selection' });
const part = (editor: EditorPage, name: string) => bar(editor).getByRole('group', { name, exact: true });
/** Read all at once, because Playwright makes Firefox crash if it looks up the buttons of a part. */
const namesIn = (editor: EditorPage, name: string) =>
  editor.page.evaluate((wanted) => {
    const parts = [...document.querySelectorAll('fieldset fieldset')];
    const own = parts.find((part) => part.querySelector('p')?.textContent === wanted);
    return [...(own?.querySelectorAll('button') ?? [])]
      .filter((button) => button.checkVisibility())
      .map((button) => button.getAttribute('aria-label') ?? button.textContent);
  }, name);
const sizes = async (editor: EditorPage) =>
  (await editor.groups()).map((tiles) => tiles.length).sort((a, b) => a - b);
const square = async (editor: EditorPage, column: number, row: number) => editor.tile(0, row * SIZE + column);
const middleOf = async (editor: EditorPage, column: number, row: number): Promise<Place> =>
  (await square(editor, column, row)).middle;

async function shiftClick(editor: EditorPage, { x, y }: Place): Promise<void> {
  await editor.page.keyboard.down('Shift');
  await editor.page.mouse.click(x, y);
  await editor.page.keyboard.up('Shift');
}
const click = (editor: EditorPage, { x, y }: Place) => editor.page.mouse.click(x, y);
/** How many edges are red. */
const redEdges = async (editor: EditorPage) =>
  (await marks(editor)).filter(({ color }) => color === RED).flatMap(({ edges }) => edges).length;

test('the bar has a part for the tiles and one for their group', async ({ editor, page }) => {
  await editor.openText(GRID);
  await click(editor, await middleOf(editor, 0, 0));
  expect(await namesIn(editor, 'Square')).toEqual(['Edit the motif of the square', 'Detach this tile']);
  expect(await namesIn(editor, 'Group of 16 tiles')).toEqual(['Turn right', 'Copy', 'Delete']);
  await shiftClick(editor, await middleOf(editor, 1, 0));
  expect(await namesIn(editor, '2 squares')).toEqual([
    'Edit the motif of the square',
    'Detach these 2 tiles',
  ]);
  await shiftClick(editor, await middleOf(editor, 0, 0));
  await expect(part(editor, 'Square')).toBeVisible();
  await shiftClick(editor, await middleOf(editor, 1, 0));
  await expect(bar(editor).getByRole('group')).toHaveCount(2);
  await expect(bar(editor)).toHaveText('Group of 16 tiles');
  // It is all about the group again, and a drag never was about anything else.
  await page.keyboard.press('Escape');
  await expect(bar(editor)).toBeEmpty();
  const from = await middleOf(editor, 2, 2);
  await editor.drag(from, shifted(from, { x: 20, y: 10 }));
  await expect(bar(editor)).toHaveText('Group of 16 tiles');
});

test('a tile on its own has one part, and all tiles of a group can’t be detached', async ({
  editor,
  page,
}) => {
  await editor.openText(TWO);
  await click(editor, (await editor.tileWith(10)).middle);
  expect(await namesIn(editor, 'Decagon')).toEqual([
    'Edit the motif of the decagon',
    'Turn right',
    'Copy',
    'Delete',
  ]);
  await expect(page.getByText('Shift-click selects more tiles.')).toBeHidden();

  await editor.openText(squares(2, 1));
  await click(editor, (await editor.tile(0, 0)).middle);
  await expect(page.getByText('Shift-click selects more tiles.')).toBeVisible();
  await shiftClick(editor, (await editor.tile(0, 1)).middle);
  expect(await namesIn(editor, '2 squares')).toEqual(['Edit the motif of the square']);
  await expect(page.getByText('Shift-click selects more tiles.')).toBeHidden();
});

test('tiles of different kinds have no motif in common', async ({ editor }) => {
  await editor.open('girih_ii');
  const tiles = at(await editor.groups(), 0);
  const [five, ten] = [5, 10].map((sides) => tiles.find(({ vertices }) => vertices.length === sides));
  if (!five || !ten) throw new Error('There are no such tiles');
  await click(editor, five.middle);
  await shiftClick(editor, ten.middle);
  expect(await namesIn(editor, '2 tiles')).toEqual(['Detach these 2 tiles']);
});

test('with Shift, a click is about the tile, wherever on it that is', async ({ editor, page }) => {
  await editor.openText(GRID);
  await click(editor, await middleOf(editor, 0, 0));
  const tile = await square(editor, 2, 1);
  // Just inside: without Shift, that would be a joined edge or a corner.
  const inside = ({ x, y }: Place): Place =>
    shifted({ x, y }, { x: (tile.middle.x - x) * 0.06, y: (tile.middle.y - y) * 0.06 });
  let count = 1;
  for (const place of [...tile.edges, ...tile.vertices]) {
    await shiftClick(editor, inside(place));
    count = count === 1 ? 2 : 1;
    await expect(part(editor, count === 2 ? '2 squares' : 'Square')).toBeVisible();
    // The next click isn't the second half of a double click, because it is elsewhere.
  }
  await expect(editor.button('Undo')).toBeDisabled();
  // A double click selects one more tile, and doesn't let go of it again.
  await page.waitForTimeout(550);
  await page.keyboard.down('Shift');
  await page.mouse.dblclick(tile.middle.x, tile.middle.y);
  await page.keyboard.up('Shift');
  await expect(part(editor, '2 squares')).toBeVisible();
});

test('with Shift, a click on another group or beside everything leaves the selection as it is', async ({
  editor,
  page,
}) => {
  await editor.openText(GRID);
  await click(editor, await middleOf(editor, 3, 3));
  await editor.button('Detach this tile').click();
  await page.keyboard.press('Escape');
  const large = at(
    (await editor.groups()).filter((tiles) => tiles.length > 1),
    0,
  );
  const single = at(
    (await editor.groups()).filter((tiles) => tiles.length === 1),
    0,
  );
  await click(editor, at(large, 0).middle);
  await shiftClick(editor, at(large, 1).middle);
  const hint = page.getByText('Only tiles of the same group can be selected together.');
  const { x, y } = at(single, 0).middle;
  await page.mouse.move(x, y);
  await expect(hint).toBeHidden();
  // The mouse rests, and only the key is pressed. That is no reason to show the keys of the canvas.
  await page.keyboard.down('Shift');
  await expect(hint).toBeVisible();
  await page.mouse.click(x, y);
  await expect(part(editor, '2 squares')).toBeVisible();
  const { left, top } = await editor.bounds();
  await page.mouse.click(left - 30, top + 20);
  await expect(part(editor, '2 squares')).toBeVisible();
  await page.keyboard.up('Shift');
  await expect(hint).toBeHidden();
  await click(editor, { x, y });
  await expect(bar(editor)).toHaveText('Square');
});

test('“Detach” shows the border first, and what comes off in one piece stays selected', async ({
  editor,
  page,
}) => {
  await editor.openText(GRID);
  await click(editor, await middleOf(editor, 1, 1));
  await shiftClick(editor, await middleOf(editor, 2, 1));
  expect(await redEdges(editor)).toBe(0);
  const button = editor.button('Detach these 2 tiles');
  await button.hover();
  await expect.poll(() => redEdges(editor)).toBe(6);
  await page.mouse.move(5, 300);
  await expect.poll(() => redEdges(editor)).toBe(0);
  // Nothing is left of it if a key changes the selection meanwhile.
  await button.hover();
  await expect.poll(() => redEdges(editor)).toBe(6);
  await page.keyboard.press('Escape');
  await expect.poll(() => redEdges(editor)).toBe(0);
  await click(editor, await middleOf(editor, 1, 1));
  await shiftClick(editor, await middleOf(editor, 2, 1));
  await button.click();
  await expect.poll(() => sizes(editor)).toEqual([2, 14]);
  await expect(bar(editor)).toHaveText('Group of 2 tiles');
  await expect.poll(() => redEdges(editor)).toBe(0);
  await editor.button('Delete').click();
  await expect.poll(() => sizes(editor)).toEqual([14]);
  await editor.button('Undo').click();
  await editor.button('Undo').click();
  await expect.poll(() => sizes(editor)).toEqual([16]);
  await expect(editor.button('Undo')).toBeDisabled();
});

test('a tile from the middle lies on its neighbors once it is off, and still finds its place again', async ({
  editor,
  page,
}) => {
  await editor.openText(readFileSync('static/slfm_files/starter/812filler.slfm', 'utf8'));
  const bowTie = (await editor.groups()).flat().find(({ vertices }) => vertices.length === 6);
  if (!bowTie) throw new Error('There is no bow tie');
  const { middle: center } = await editor.bounds();
  await click(editor, bowTie.middle);
  await editor.button('Detach this tile').click();
  await expect.poll(() => sizes(editor)).toEqual([1, 12]);
  // Of all edges that are as long, only those around the gap are left, because elsewhere tiles would overlap.
  await editor.canvas.focus();
  await page.keyboard.press('e');
  await expect(bar(editor)).toContainText('Pick one of the marked edges');
  await page.keyboard.press('ArrowRight');
  await expect(bar(editor)).toContainText('Press Enter to join these two edges');
  await page.keyboard.press('Enter');
  await expect.poll(() => sizes(editor)).toEqual([13]);
  // The others have moved too when it came off.
  const { middle: now } = await editor.bounds();
  const place = shifted(bowTie.middle, { x: now.x - center.x, y: now.y - center.y });
  const back = (await editor.groups()).flat().filter(({ vertices }) => vertices.length === 6);
  expect(Math.min(...back.map(({ middle }) => far(middle, place)))).toBeLessThan(0.5);
});

test('tiles that don’t touch come off one by one', async ({ editor }) => {
  await editor.openText(GRID);
  await click(editor, await middleOf(editor, 0, 0));
  await shiftClick(editor, await middleOf(editor, 3, 0));
  await editor.button('Detach these 2 tiles').click();
  await expect.poll(() => sizes(editor)).toEqual([1, 1, 14]);
  await expect(bar(editor)).toBeEmpty();
});

test('with Shift, a corner still turns the group in steps', async ({ editor, page }) => {
  await editor.openText(GRID);
  const { vertices, middle } = await square(editor, 0, 0);
  await click(editor, middle);
  const { left, right, top, bottom } = await editor.bounds();
  const pivot = { x: (left + right) / 2, y: (top + bottom) / 2 };
  const corner = at(
    vertices.toSorted((a, b) => far(b, pivot) - far(a, pivot)),
    0,
  );
  await page.keyboard.down('Shift');
  // By 40°, which is nearest to three steps of 15°.
  const turned = (angle: number): Place => {
    const [x, y] = [corner.x - pivot.x, corner.y - pivot.y];
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    return shifted(pivot, { x: x * cos - y * sin, y: x * sin + y * cos });
  };
  await editor.drag(corner, turned((40 * Math.PI) / 180));
  await page.keyboard.up('Shift');
  const now = (await square(editor, 0, 0)).vertices;
  const goal = turned(Math.PI / 4);
  expect(Math.min(...now.map((vertex) => far(vertex, goal)))).toBeLessThan(1);
  await expect(bar(editor)).toContainText('Square');
});

test('while a seam is there, nothing changes on the way over tiles, and a click selects a tile', async ({
  editor,
  page,
}) => {
  await editor.openText(GRID);
  const { edges } = await square(editor, 1, 2);
  const from = at(edges, 3);
  await click(editor, from);
  await expect(bar(editor)).toContainText('Split into');
  const to = await middleOf(editor, 3, 0);
  await page.mouse.move(from.x + 15, from.y - 15);
  const before = await marks(editor);
  expect(before.length).toBeGreaterThan(0);
  for (const row of [1, 2, 3])
    for (const column of [0, 1, 2, 3]) {
      const { x, y } = await middleOf(editor, column, row);
      await page.mouse.move(x, y);
      expect(await marks(editor)).toEqual(before);
    }
  await click(editor, to);
  await expect(part(editor, 'Square')).toBeVisible();
  await expect.poll(() => redEdges(editor)).toBe(0);
  expect(await sizes(editor)).toEqual([16]);
});

test('the keyboard selects tiles and detaches them', async ({ editor, page }) => {
  await editor.openText(GRID);
  await editor.canvas.focus();
  await page.keyboard.press('g');
  await page.keyboard.press('t');
  await expect(part(editor, 'Square')).toBeVisible();
  await page.keyboard.press('Shift+T');
  await expect(part(editor, '2 squares')).toBeVisible();
  await page.keyboard.press('Shift+ArrowDown');
  await expect(part(editor, '2 squares')).toBeVisible();
  const [x, y] = [(await editor.bounds()).left, (await editor.bounds()).top];
  // Without Shift, the arrow keys move the group as always.
  await page.keyboard.press('ArrowRight');
  expect((await editor.bounds()).left).toBeGreaterThan(x + 5);
  expect((await editor.bounds()).top).toBeCloseTo(y);
  await page.keyboard.press('t');
  await expect(part(editor, 'Square')).toBeVisible();
  await page.keyboard.press('Shift+T');
  await page.keyboard.press('Enter');
  await expect.poll(() => sizes(editor)).toEqual([2, 14]);
});

test.describe('with fingers', () => {
  test.skip(({ browserName }) => browserName === 'firefox', 'Playwright has no fingers there');
  test.use({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true });

  test('a button selects several tiles', async ({ editor, page }) => {
    await editor.openText(GRID);
    const tap = ({ x, y }: Place) => page.touchscreen.tap(x, y);
    const several = editor.button('Select several');
    await tap(await middleOf(editor, 0, 0));
    await expect(several).toHaveAttribute('aria-pressed', 'false');
    // Until then, a tap selects one, as a click does.
    await tap(await middleOf(editor, 1, 0));
    await expect(part(editor, 'Square')).toBeVisible();
    await several.tap();
    await expect(page.getByText('Tap more tiles, or a selected one to let go of it.')).toBeVisible();
    await tap(await middleOf(editor, 1, 1));
    await expect(part(editor, '2 squares')).toBeVisible();
    // Everything is still in the window.
    const box = await bar(editor).boundingBox();
    expect(box?.x).toBeGreaterThanOrEqual(0);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(375);
    await editor.button('Detach these 2 tiles').tap();
    await expect.poll(() => sizes(editor)).toEqual([2, 14]);
  });

  test('on a phone that lies on its side, nothing lies over the bar at the top', async ({ editor, page }) => {
    await page.setViewportSize({ width: 667, height: 375 });
    await editor.openText(GRID);
    const { x, y } = await middleOf(editor, 0, 0);
    await page.touchscreen.tap(x, y);
    await editor.button('Select several').tap();
    await expect(page.getByText('Tap more tiles, or a selected one to let go of it.')).toBeHidden();
    const canvas = await editor.canvasBox();
    const box = await bar(editor).boundingBox();
    expect(box?.y).toBeGreaterThanOrEqual(canvas.y);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(667);
  });

  test('another group says why it isn’t selected, and the last tile ends it', async ({ editor, page }) => {
    await editor.openText(GRID);
    const tap = ({ x, y }: Place) => page.touchscreen.tap(x, y);
    await tap(await middleOf(editor, 3, 0));
    await editor.button('Detach this tile').tap();
    await expect.poll(() => sizes(editor)).toEqual([1, 15]);
    const groups = (await editor.groups()).toSorted((a, b) => a.length - b.length);
    const [single, large] = [at(groups, 0), at(groups, 1)];
    await tap(at(large, 0).middle);
    await editor.button('Select several').tap();
    await tap(at(single, 0).middle);
    await expect(editor.notice).toContainText('Only tiles of the same group can be selected together.');
    await expect(part(editor, 'Square')).toBeVisible();
    await tap(at(large, 0).middle);
    await expect(bar(editor)).toHaveText('Group of 15 tiles');
    await tap(at(large, 1).middle);
    await expect(editor.button('Select several')).toHaveAttribute('aria-pressed', 'false');
  });
});
