import { DECAGON, designText, place, SQUARE, TRIANGLE } from './support/designs.ts';
import type { EditorPage, Place, TileOnScreen } from './support/editorPage.ts';
import { expect, test } from './support/test.ts';
import { at, far, moved, shifted } from './support/tileParts.ts';

/** Clockwise on the screen. */
function turned(by: number, around: Place, { x, y }: Place): Place {
  const [cos, sin] = [Math.cos((by * Math.PI) / 180), Math.sin((by * Math.PI) / 180)];
  const [dx, dy] = [x - around.x, y - around.y];
  return { x: around.x + cos * dx - sin * dy, y: around.y + sin * dx + cos * dy };
}
/** How far the corners of a tile are from where they are after turning it. */
const missedTurn = (before: TileOnScreen, after: TileOnScreen, by: number, around: Place): number =>
  Math.max(...before.vertices.map((corner, i) => far(turned(by, around, corner), at(after.vertices, i))));
const TWO = designText([SQUARE, DECAGON], place(SQUARE, 0, 0, 20), place(DECAGON, 260, 40, 7));
/** The first one is in the middle of the view. */
const BESIDE_MIDDLE = designText(
  [SQUARE, TRIANGLE],
  place(SQUARE, 0, 0, 20),
  place(TRIANGLE, 100, 0),
  place(TRIANGLE, -100, 0),
);
const bar = (editor: EditorPage) => editor.page.getByRole('group', { name: 'Selection' });

for (const zoomSteps of [-5, 0, 3]) {
  test(`dragging a corner turns the group around its middle, ${zoomSteps} zoom steps in`, async ({
    editor,
    page,
  }) => {
    await editor.openText(BESIDE_MIDDLE);
    for (let i = 0; i < Math.abs(zoomSteps); i++) await page.keyboard.press(zoomSteps < 0 ? '-' : '+');
    const before = await editor.tileWith(4);
    const other = await editor.tileWith(3);
    const corner = at(before.vertices, 2);
    const goal = turned(40, before.middle, corner);
    await editor.drag(corner, goal, {
      meanwhile: async () => {
        expect(missedTurn(before, await editor.tileWith(4), 40, before.middle)).toBeLessThan(0.5);
        await page.keyboard.down('Shift');
        await page.mouse.move(goal.x + 1, goal.y);
        expect(missedTurn(before, await editor.tileWith(4), 45, before.middle)).toBeLessThan(0.01);
      },
    });
    await page.keyboard.up('Shift');
    expect(missedTurn(before, await editor.tileWith(4), 45, before.middle)).toBeLessThan(0.01);
    expect(await editor.tileWith(3)).toEqual(other);
    await editor.button('Undo').click();
    expect(moved(await editor.tileWith(4), before)).toBeLessThan(0.01);
    await expect(editor.button('Undo')).toBeDisabled();
  });
}

test('however often a group is turned, its middle stays where it is', async ({ editor, page }) => {
  await editor.open('girih_i');
  const before = await editor.tile(0);
  await page.keyboard.down('Shift');
  // 24 times 15 degrees
  await page.mouse.click(before.middle.x, before.middle.y);
  await page.keyboard.up('Shift');
  for (let i = 0; i < 24; i++) await page.keyboard.press('r');
  expect(moved(await editor.tile(0), before)).toBeLessThan(0.01);
  await page.keyboard.press('Shift+R');
  await page.keyboard.press('r');
  expect(moved(await editor.tile(0), before)).toBeLessThan(0.01);
});

test('Escape puts a group back that is being turned', async ({ editor, page }) => {
  await editor.openText(TWO);
  const before = await editor.tileWith(4);
  const corner = at(before.vertices, 0);
  await editor.drag(corner, turned(70, before.middle, corner), {
    meanwhile: () => page.keyboard.press('Escape'),
  });
  expect(await editor.tileWith(4)).toEqual(before);
  await expect(editor.button('Undo')).toBeDisabled();
});

test('a corner that is let go where it was makes no step', async ({ editor, page }) => {
  await editor.openText(TWO);
  const before = await editor.tileWith(4);
  const corner = at(before.vertices, 0);
  await page.keyboard.down('Shift');
  await editor.drag(corner, turned(5, before.middle, corner));
  await page.keyboard.up('Shift');
  expect(await editor.tileWith(4)).toEqual(before);
  await expect(editor.button('Undo')).toBeDisabled();
});

test('the arrow keys move what is selected, and otherwise the view', async ({ editor, page }) => {
  await editor.openText(TWO);
  const [square, decagon] = [await editor.tileWith(4), await editor.tileWith(10)];
  await page.mouse.click(square.middle.x, square.middle.y);
  await expect(bar(editor)).toContainText('1 tile');
  for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowUp');
  const goal = shifted(square.middle, { x: 60, y: -10 });
  expect(far((await editor.tileWith(4)).middle, goal)).toBeLessThan(0.01);
  expect(await editor.tileWith(10)).toEqual(decagon);
  await page.keyboard.press('r');
  // One step for all moves, and one for the turn.
  await page.keyboard.press('Control+z');
  expect(far((await editor.tileWith(4)).middle, goal)).toBeLessThan(0.01);
  await page.keyboard.press('Control+z');
  expect(moved(await editor.tileWith(4), square)).toBeLessThan(0.01);
  await expect(editor.button('Undo')).toBeDisabled();

  await page.keyboard.press('Escape');
  await expect(bar(editor)).toBeEmpty();
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await editor.tileWith(10)).middle.x).toBeLessThan(decagon.middle.x - 50);
});

test('what was dragged is selected, but an edge goes on waiting', async ({ editor, page }) => {
  await editor.openText(TWO);
  const [square, decagon] = [await editor.tile(0), await editor.tile(1)];
  await editor.drag(square.middle, shifted(square.middle, { x: -40 }));
  await expect(bar(editor)).toContainText('1 tile');
  const edge = at(decagon.edges, 5);
  await page.mouse.click(edge.x, edge.y);
  await editor.drag(shifted(square.middle, { x: -40 }), square.middle);
  await expect(bar(editor)).toContainText('Pick one of the marked edges');
});
