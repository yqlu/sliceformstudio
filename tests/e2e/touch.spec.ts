import type { Locator } from '@playwright/test';
import { DECAGON, designText, place, SQUARE, TRIANGLE } from './support/designs.ts';
import type { EditorPage, Place } from './support/editorPage.ts';
import { expect, test } from './support/test.ts';
import { ACCENT, at, beyond, card, drawnOn, far, marks, moved, RED, shifted } from './support/tileParts.ts';

test.skip(({ browserName }) => browserName !== 'chromium', 'Only Chromium has fingers for tests');
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

const TWO = designText([SQUARE, DECAGON], place(SQUARE, 0, 0, 20), place(DECAGON, 200, 40, 7));
const bar = (editor: EditorPage) => editor.page.getByRole('group', { name: 'Selection' });
const sizes = async (editor: EditorPage) => (await editor.groups()).map((tiles) => tiles.length);
const tap = (editor: EditorPage, { x, y }: Place) => editor.page.touchscreen.tap(x, y);

test('one finger on a tile moves its group, and a second one puts it back and zooms', async ({
  editor,
  page,
}) => {
  await editor.openText(TWO);
  const [square, decagon] = [await editor.tileWith(4), await editor.tileWith(10)];
  const to = shifted(square.middle, { x: 10, y: 120 });
  await editor.touch([{ from: square.middle, to }]);
  expect(far((await editor.tileWith(4)).middle, to)).toBeLessThan(0.5);
  expect(await editor.tileWith(10)).toEqual(decagon);
  // Right after a swipe, the browser takes a tap as the end of it.
  await page.keyboard.press('Control+z');
  await expect(editor.button('Undo')).toBeDisabled();

  const zoom = await editor.zoom();
  const { middle } = decagon;
  await editor.touch([
    { from: shifted(middle, { x: -20 }), to: shifted(middle, { x: -60 }) },
    { from: shifted(middle, { x: 20 }), to: shifted(middle, { x: 60 }) },
  ]);
  await expect.poll(() => editor.zoom()).toBeGreaterThan(zoom * 1.5);
  await expect(editor.button('Undo')).toBeDisabled();
});

test('a corner turns the group', async ({ editor }) => {
  await editor.openText(TWO);
  const { vertices, middle } = await editor.tile(1);
  // To the opposite corner, on a line that isn't through the middle.
  const from = beyond(await editor.tile(1), at(vertices, 0), 6);
  const to = shifted(middle, { x: middle.y - from.y, y: from.x - middle.x });
  await editor.touch([{ from, to }]);
  const after = await editor.tile(1);
  expect(far(after.middle, middle)).toBeLessThan(0.5);
  expect(far(at(after.vertices, 0), at(vertices, 0))).toBeGreaterThan(20);
});

test('two taps on edges join them, and the inside of a small tile can still be tapped', async ({
  editor,
}) => {
  await editor.openText(TWO);
  const [square, decagon] = [await editor.tile(0), await editor.tile(1)];
  await tap(editor, square.middle);
  await expect(bar(editor)).toContainText('1 tile');
  await tap(editor, beyond(square, at(square.edges, 1), 10));
  await expect(bar(editor)).toContainText('Pick one of the marked edges');
  await tap(editor, beyond(decagon, at(decagon.edges, 5), 14));
  expect(await sizes(editor)).toEqual([2]);
});

test('an edge can be dragged to another one', async ({ editor }) => {
  await editor.openText(TWO);
  const [square, decagon] = [await editor.tile(0), await editor.tile(1)];
  await editor.touch([{ from: at(square.edges, 1), to: beyond(decagon, at(decagon.edges, 5), 18) }]);
  expect(await sizes(editor)).toEqual([2]);
});

test('a joined edge needs a second tap or the button to break', async ({ editor, page }) => {
  await editor.openText(TWO);
  const [square, decagon] = [await editor.tile(0), await editor.tile(1)];
  await tap(editor, at(square.edges, 1));
  await tap(editor, at(decagon.edges, 5));
  await page.waitForTimeout(600);
  const joined = at((await editor.tile(0, 0)).edges, 5);

  // A double tap doesn't, because it can be meant for a tile.
  await tap(editor, joined);
  await tap(editor, joined);
  expect(await sizes(editor)).toEqual([2]);
  expect((await marks(editor)).map(({ color }) => color)).toEqual([RED]);
  await page.waitForTimeout(600);
  await tap(editor, joined);
  expect(await sizes(editor)).toEqual([1, 1]);

  await editor.button('Undo').tap();
  await tap(editor, joined);
  await editor.button('Break this join').tap();
  expect(await sizes(editor)).toEqual([1, 1]);
});

/** A list goes on scrolling for a moment after a swipe, and a card that is measured then is somewhere else when it is held. */
const hasStopped = (list: Locator): Promise<void> =>
  list.evaluate(async (element) => {
    let last = -1;
    for (let still = 0; still < 10; still = element.scrollLeft === last ? still + 1 : 0) {
      last = element.scrollLeft;
      await new Promise(requestAnimationFrame);
    }
  });

test('a tile comes from the palette with a finger, and a swipe along the palette only scrolls it', async ({
  editor,
}) => {
  await editor.openText(
    designText([DECAGON, SQUARE, TRIANGLE, { ...SQUARE, id: 'more' as typeof SQUARE.id }]),
  );
  const list = editor.palette.getByRole('list');
  const from = (await drawnOn(card(editor, 'Decagon'))).middle;
  await editor.touch([{ from, to: shifted(from, { x: -120, y: -4 }) }]);
  await expect.poll(() => list.evaluate((element) => element.scrollLeft)).toBeGreaterThan(50);
  await hasStopped(list);
  expect(await sizes(editor)).toEqual([]);

  // It is in view however far the swipe went, and those on both sides may not be.
  const triangle = card(editor, 'Triangle');
  const { middle } = await editor.canvasBox();
  await editor.touch([{ from: (await drawnOn(triangle)).middle, to: middle }]);
  expect(far((await editor.tile(0)).middle, middle)).toBeLessThan(0.5);
  // Held by an edge, it is joined.
  const target = at((await editor.tile(0)).edges, 0);
  const edge = at((await drawnOn(triangle)).edges, 2);
  await editor.touch([{ from: edge, to: target }]);
  expect(await sizes(editor)).toEqual([2]);
});

test('the bar for the selection fits on the screen', async ({ editor }) => {
  await editor.open('girih_ii');
  const { middle } = await editor.tile(0);
  await tap(editor, middle);
  for (const select of [
    () => tap(editor, middle),
    async () => tap(editor, (await drawnOn(card(editor, '6-sided tile').first())).middle),
  ]) {
    await select();
    await expect(bar(editor)).toBeInViewport({ ratio: 1 });
    for (const button of await bar(editor).getByRole('button').all()) {
      await expect(button).toBeInViewport({ ratio: 1 });
      expect((await button.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    }
  }
  expect((await marks(editor)).some(({ color }) => color === ACCENT)).toBe(false);
  expect(moved(await editor.tile(0), await editor.tile(0))).toBe(0);
});

test.describe('on a small phone', () => {
  test.use({ viewport: { width: 375, height: 667 } });

  test('a tap where the bar for the selection will be only selects', async ({ editor, page }) => {
    await editor.open();
    await editor.button('Octagons and squares').tap();
    await expect.poll(() => sizes(editor)).toEqual([13]);
    const { middle } = await editor.tile(0);
    await tap(editor, middle);
    const box = await bar(editor).boundingBox();
    if (!box) throw new Error('There is no bar');
    await page.keyboard.press('Escape');
    const y = box.y + box.height / 2;
    expect((await editor.bounds()).bottom).toBeGreaterThan(y);
    // Tiles and joined edges, wherever its buttons are.
    for (let x = box.x + 5; x < box.x + box.width; x += 20) {
      await expect(bar(editor)).toBeEmpty();
      await tap(editor, { x, y });
      await expect(bar(editor)).not.toBeEmpty();
      // The click comes a moment after the tap.
      await page.waitForTimeout(100);
      expect(await sizes(editor)).toEqual([13]);
      await page.keyboard.press('Escape');
    }
    await expect(editor.button('Undo')).toBeDisabled();

    // A tap of its own works at once. In the same place it would count as the second half of a double tap.
    const clear = (await editor.groups()).flat().find((tile) => tile.middle.y < box.y - 20);
    await tap(editor, at(clear ? [clear.middle] : [], 0));
    await bar(editor).getByRole('button', { name: 'Delete' }).tap();
    expect(await sizes(editor)).toEqual([]);
  });
});
