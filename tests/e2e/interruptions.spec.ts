import { designText, place, SQUARE } from './support/designs.ts';
import { devTools } from './support/devTools.ts';
import type { EditorPage, Place } from './support/editorPage.ts';
import { expect, test } from './support/test.ts';
import { at, card, drawnOn, far, shifted } from './support/tileParts.ts';

// What can come in the way of a press on the canvas. Afterwards, everything has to be as before.

const ONE = designText([SQUARE], place(SQUARE, 0, 0));
const bar = (editor: EditorPage) => editor.page.getByRole('group', { name: 'Selection' });
const nameField = ({ page }: EditorPage) => page.getByRole('textbox', { name: 'Name of the design' });
const contains = ({ x, y, width, height }: Place & { width: number; height: number }, at: Place) =>
  at.x > x + 4 && at.x < x + width - 4 && at.y > y + 4 && at.y < y + height - 4;

/** Holds back the file of a starter. Returns what lets it through. */
async function holdBack({ page }: EditorPage, file: string): Promise<() => void> {
  let release = () => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(`**/starter/${file}.slfm`, async (route) => {
    await released;
    await route.continue();
  });
  return release;
}

test.describe('on a screen that also takes fingers', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Only Chromium has fingers for tests');
  test.use({ hasTouch: true });

  test('a finger that comes down while the mouse drags a group puts it back', async ({ editor, page }) => {
    await editor.openText(ONE);
    const { middle } = await editor.tile(0);
    const { x, y } = await editor.canvasBox();
    await editor.drag(middle, shifted(middle, { x: 150 }), {
      meanwhile: async () => {
        await page.touchscreen.tap(x + 60, y + 60);
        expect((await editor.tile(0)).middle).toEqual(middle);
      },
    });
    expect((await editor.tile(0)).middle).toEqual(middle);
    await expect(editor.button('Undo')).toBeDisabled();
  });
});

test('a drag ends when the mouse comes back without a pressed button', async ({ editor, page }) => {
  await editor.openText(ONE);
  const { middle } = await editor.tile(0);
  const client = await devTools(page);
  await editor.drag(middle, shifted(middle, { x: 150 }), {
    meanwhile: async () => {
      const { x, y } = shifted(middle, { x: 170 });
      await client.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, buttons: 0 });
      expect((await editor.tile(0)).middle).toEqual(middle);
    },
  });
  expect((await editor.tile(0)).middle).toEqual(middle);
  await expect(editor.button('Undo')).toBeDisabled();
});

test('shortcuts wait until a pressed button is let go', async ({ editor, page }) => {
  await editor.openText(ONE);
  const { x, y } = (await editor.tile(0)).middle;
  await page.mouse.click(x, y);
  await page.keyboard.press('ArrowRight');
  for (const [i, key] of ['n', 'Delete', 'Control+z'].entries()) {
    // Not twice in the same place, because that would be a double click.
    await page.mouse.move(x + 4, y - 12 + 8 * i);
    await page.mouse.down();
    await page.keyboard.press(key);
    await page.mouse.up();
    expect(await editor.groups()).toHaveLength(1);
    expect(far((await editor.tile(0)).middle, { x: x + 10, y })).toBeLessThan(0.01);
    await expect(bar(editor)).toContainText('1 tile');
  }
  await page.keyboard.press('Control+z');
  await expect(editor.button('Undo')).toBeDisabled();
});

test('a press that ends beside the canvas is no click', async ({ editor, page }) => {
  await editor.open('girih_ii');
  const canvas = await editor.canvasBox();
  // Until a joined edge is next to the palette.
  const { left } = await editor.bounds();
  const from = { x: canvas.middle.x, y: canvas.y + 30 };
  await editor.drag(from, shifted(from, { x: canvas.x - left - 150 }));
  const edges = at(await editor.groups(), 0).flatMap((tile) => tile.edges);
  const isJoined = (edge: Place) => edges.filter((other) => far(edge, other) < 0.5).length === 2;
  const near = edges.filter((edge) => edge.x > canvas.x + 2 && isJoined(edge));
  const { x, y } = at(
    near.toSorted((a, b) => a.x - b.x),
    0,
  );
  await page.mouse.move(x, y);
  await page.mouse.down();
  // In one go, so that the canvas hears of no move.
  await page.mouse.move(canvas.x - 60, y);
  await page.mouse.up();
  expect(await editor.groups()).toHaveLength(1);
  await expect(editor.button('Undo')).toBeDisabled();
});

test('the second half of a double click on a picture of a design isn’t for the canvas', async ({
  editor,
  page,
}) => {
  const release = await holdBack(editor, 'squares');
  await editor.open('girih_ii');
  const tiles = at(await editor.groups(), 0);
  await editor.button('New').click();
  const picture = editor.button('Squares');
  await picture.scrollIntoViewIfNeeded();
  const box = await picture.boundingBox();
  const under = tiles.find(({ middle }) => box && contains(box, middle));
  if (!under) throw new Error('There is no tile behind the picture');
  await page.mouse.dblclick(under.middle.x, under.middle.y);
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(bar(editor)).toBeEmpty();
  release();
  await expect(nameField(editor)).toHaveValue('Squares');
  await expect(bar(editor)).toBeEmpty();
  await expect(editor.button('Undo')).toBeDisabled();
});

test('a drag ends without a word when another design opens', async ({ editor, page }) => {
  const canvas = () => editor.canvasBox();
  const starts: readonly (() => Promise<Place>)[] = [
    async () => (await editor.tile(0)).middle,
    async () => (await drawnOn(card(editor, 'Decagon'))).middle,
  ];
  for (const start of starts) {
    const release = await holdBack(editor, 'squares');
    await editor.open('girih_ii');
    await editor.button('New').click();
    await editor.button('Squares').click();
    await expect(page.getByRole('dialog')).toBeHidden();
    await editor.drag(await start(), shifted((await canvas()).middle, { x: 90, y: 40 }), {
      meanwhile: async () => {
        release();
        await expect(nameField(editor)).toHaveValue('Squares');
      },
    });
    expect((await editor.groups()).map((tiles) => tiles.length)).toEqual([13]);
    // Long enough for a message to come.
    await page.waitForTimeout(400);
    await expect(page.getByText('That part of the design is gone')).toBeHidden();
    await expect(editor.button('Undo')).toBeDisabled();
    await page.unrouteAll();
  }
});
