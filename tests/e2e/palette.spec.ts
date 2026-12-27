import { DECAGON, designText, place, RECTANGLE, SQUARE, TRIANGLE } from './support/designs.ts';
import type { EditorPage } from './support/editorPage.ts';
import { expect, test } from './support/test.ts';
import { ACCENT, at, beyond, card, drawnOn, far, marks, shifted } from './support/tileParts.ts';

const ONE = designText([SQUARE, DECAGON, RECTANGLE], place(DECAGON, 0, 0, 7));
const EMPTY = designText([SQUARE, DECAGON]);
const bar = (editor: EditorPage) => editor.page.getByRole('group', { name: 'Selection' });
const sizes = async (editor: EditorPage) => (await editor.groups()).map((tiles) => tiles.length);
const side = (tile: Awaited<ReturnType<EditorPage['tile']>>) =>
  far(at(tile.vertices, 0), at(tile.vertices, 1));

test.describe('a tile that is dragged from its card', () => {
  for (const zoomSteps of [-4, 0, 2]) {
    test(`is as large as on the canvas, and lands where it is let go, ${zoomSteps} zoom steps in`, async ({
      editor,
      page,
    }) => {
      await editor.openText(ONE);
      for (let i = 0; i < Math.abs(zoomSteps); i++) await page.keyboard.press(zoomSteps < 0 ? '-' : '+');
      const { x, y } = await editor.canvasBox();
      const to = { x: x + 100, y: y + 120 };
      const picture = page.locator('.fixed svg path').first();
      await editor.drag((await drawnOn(card(editor, 'Square'))).middle, to, {
        meanwhile: async () => {
          const box = await picture.boundingBox();
          if (!box) throw new Error('There is no picture of the tile');
          expect(far({ x: box.x + box.width / 2, y: box.y + box.height / 2 }, to)).toBeLessThan(1);
          // The width of its lines counts too.
          expect(Math.abs(box.width - side(await editor.tile(0)))).toBeLessThan(4);
        },
      });
      await expect(picture).toBeHidden();
      const placed = await editor.tile(1);
      expect(far(placed.middle, to)).toBeLessThan(0.5);
      await expect(bar(editor)).toContainText('Square');
      await editor.button('Undo').click();
      expect(await sizes(editor)).toEqual([1]);
      await expect(editor.button('Undo')).toBeDisabled();
    });
  }

  test('changes nothing if it is let go outside of the canvas or if someone presses Escape', async ({
    editor,
    page,
  }) => {
    await editor.openText(ONE);
    const from = (await drawnOn(card(editor, 'Square'))).middle;
    const { middle } = await editor.canvasBox();
    for (const to of [shifted(from, { y: 300 }), { x: middle.x, y: 10 }, shifted(from, { x: 20 })]) {
      await editor.drag(from, to);
      expect(await sizes(editor)).toEqual([1]);
    }
    // It was a drag, and not a click on the card.
    await expect(card(editor, 'Square')).toHaveAttribute('aria-pressed', 'false');
    await editor.drag(from, shifted(middle, { x: 200 }), { meanwhile: () => page.keyboard.press('Escape') });
    expect(await sizes(editor)).toEqual([1]);
    await expect(editor.button('Undo')).toBeDisabled();
  });

  test('lands under what floats above the canvas', async ({ editor, page }) => {
    await editor.openText(ONE);
    await page.keyboard.press('Control+s');
    const saved = page.getByText(/^Saved as/);
    await expect(saved).toBeVisible();
    const from = (await drawnOn(card(editor, 'Square'))).middle;
    const obstacles = [saved, editor.button('Zoom in'), bar(editor)];
    for (const [i, obstacle] of obstacles.entries()) {
      const box = await obstacle.boundingBox();
      if (!box) throw new Error('Nothing is in the way');
      const to = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      await editor.drag(from, to);
      expect(await sizes(editor)).toHaveLength(2 + i);
      expect(far((await editor.tile(1 + i)).middle, to)).toBeLessThan(0.5);
    }
  });

  test('is joined if it is held by an edge and let go near another one', async ({ editor, page }) => {
    await editor.openText(ONE);
    const decagon = await editor.tile(0);
    const target = at(decagon.edges, 3);
    const from = at((await drawnOn(card(editor, 'Square'))).edges, 2);
    await editor.drag(from, beyond(decagon, target, 9), {
      meanwhile: async () => {
        const picked = (await marks(editor)).filter(({ color }) => color === ACCENT);
        expect(far(at(at(picked, 0).edges, 0), target)).toBeLessThan(0.01);
      },
    });
    expect(await sizes(editor)).toEqual([2]);
    expect(far(at((await editor.tile(0, 1)).edges, 2), target)).toBeLessThan(0.01);
    await editor.button('Undo').click();

    // Anywhere else, this edge is where it is let go. It is marked on the way there.
    const free = beyond(decagon, target, 60);
    const held = page.locator('.fixed svg path.stroke-accent');
    await editor.drag(from, free, {
      meanwhile: async () => {
        const box = await held.boundingBox();
        if (!box) throw new Error('The edge isn’t marked');
        expect(far({ x: box.x + box.width / 2, y: box.y + box.height / 2 }, free)).toBeLessThan(1);
      },
    });
    expect(await sizes(editor)).toEqual([1, 1]);
    expect(far(at((await editor.tile(1)).edges, 2), free)).toBeLessThan(0.5);
  });
});

test.describe('an edge of a card', () => {
  test('and one on the canvas make a joined copy, in either order', async ({ editor, page }) => {
    await editor.openText(ONE);
    const target = at((await editor.tile(0)).edges, 3);
    const edge = at((await drawnOn(card(editor, 'Square'))).edges, 1);
    const clicks = [edge, target];
    for (const order of [clicks, clicks.toReversed()]) {
      for (const { x, y } of order) await page.mouse.click(x, y);
      expect(await sizes(editor)).toEqual([2]);
      expect(far(at((await editor.tile(0, 1)).edges, 1), target)).toBeLessThan(0.01);
      await expect(bar(editor)).toBeEmpty();
      await editor.button('Undo').click();
      await expect(editor.button('Undo')).toBeDisabled();
    }
  });

  test('can be left again, and doesn’t select the card', async ({ editor, page }) => {
    await editor.openText(ONE);
    const { x, y } = at((await drawnOn(card(editor, 'Square'))).edges, 1);
    await page.mouse.click(x, y);
    await expect(bar(editor)).toContainText('Pick one of the marked edges');
    await expect(card(editor, 'Square')).toHaveAttribute('aria-pressed', 'false');
    await page.mouse.click(x, y);
    await expect(bar(editor)).toBeEmpty();
    // Neither does a double click there add a copy.
    await page.mouse.dblclick(x, y);
    expect(await sizes(editor)).toEqual([1]);
  });

  test('that doesn’t fit is refused', async ({ editor, page }) => {
    await editor.openText(ONE);
    const target = at((await editor.tile(0)).edges, 3);
    await page.mouse.click(target.x, target.y);
    const { x, y } = at((await drawnOn(card(editor, '4-sided tile'))).edges, 0);
    await page.mouse.click(x, y);
    await expect(editor.notice).toContainText('different lengths');
    expect(await sizes(editor)).toEqual([1]);
  });

  test('is marked if the edge that waits on the canvas fits it', async ({ editor, page }) => {
    await editor.openText(ONE);
    const target = at((await editor.tile(0)).edges, 3);
    const marked = (name: string) => card(editor, name).locator('svg g path');
    await expect(marked('Square')).toHaveCount(0);
    await page.mouse.click(target.x, target.y);
    await expect(marked('Square')).toHaveCount(4);
    // Not its two long ones.
    await expect(marked('4-sided tile')).toHaveCount(2);
  });

  test('isn’t in the way of the pencil', async ({ editor, page }) => {
    await editor.openText(ONE);
    await editor.pencil(1).click();
    await expect(page.getByRole('region', { name: 'Decagon' })).toBeVisible();
    await expect(bar(editor)).toBeEmpty();
  });
});

test.describe('a copy in the middle of the view', () => {
  test('comes with Enter, a double click or the button, next to the others and in view', async ({
    editor,
    page,
  }) => {
    await editor.openText(EMPTY);
    const square = card(editor, 'Square');
    await square.press('Enter');
    const { middle, ...box } = await editor.canvasBox();
    expect(far((await editor.tile(0)).middle, middle)).toBeLessThan(0.5);
    await square.press('Enter');
    const { x, y } = (await drawnOn(square)).middle;
    await page.mouse.dblclick(x, y);
    await card(editor, 'Decagon').press('Space');
    for (let i = 0; i < 20; i++) await editor.button('Add to canvas').click();
    const tiles = (await editor.groups()).flat();
    expect(tiles).toHaveLength(23);
    const radius = ({ middle: center, vertices }: (typeof tiles)[number]) =>
      Math.max(...vertices.map((corner) => far(corner, center)));
    for (const [i, tile] of tiles.entries()) {
      for (const other of tiles.slice(i + 1)) {
        expect(far(tile.middle, other.middle)).toBeGreaterThan(radius(tile) + radius(other));
      }
    }
    const last = at(tiles, -1);
    expect(last.middle.x - radius(last)).toBeGreaterThan(box.x);
    expect(last.middle.x + radius(last)).toBeLessThan(box.x + box.width);
    expect(last.middle.y - radius(last)).toBeGreaterThan(box.y);
    expect(last.middle.y + radius(last)).toBeLessThan(box.y + box.height);
  });
});

test.describe('a card', () => {
  test('can be selected, copied and deleted', async ({ editor, page }) => {
    await editor.openText(EMPTY);
    const squares = card(editor, 'Square');
    await squares.click({ position: { x: 20, y: 90 } });
    await expect(bar(editor)).toContainText('Square in the palette');
    await page.keyboard.press('d');
    await expect(squares).toHaveCount(2);
    // The copy is selected now.
    await expect(squares.first()).toHaveAttribute('aria-pressed', 'false');
    await expect(squares.last()).toHaveAttribute('aria-pressed', 'true');
    // Everything that is about one of the two says which.
    await expect(squares.last()).toHaveAccessibleName(/^Square 2, /);
    await expect(bar(editor)).toContainText('Square 2 in the palette');
    await expect(editor.pencil(-1)).toHaveAccessibleName('Edit the motif of the square 2');
    await editor.pencil(-1).click();
    await expect(page.getByRole('region', { name: 'Square 2' })).toBeVisible();
    await page.keyboard.press('Escape');
    await squares.last().press('Space');
    await page.keyboard.press('Delete');
    await expect(squares).toHaveCount(1);
    await expect(bar(editor)).toBeEmpty();
    await page.keyboard.press('Control+z');
    await expect(squares).toHaveCount(2);
    await squares.last().press('Space');
    await bar(editor).getByRole('button', { name: 'Delete' }).click();
    await expect(squares).toHaveCount(1);
  });

  test('stays while there are copies on the canvas, and shows them', async ({ editor, page }) => {
    await editor.openText(
      designText([TRIANGLE, SQUARE], place(TRIANGLE, 0, 0), place(TRIANGLE, 900, 600), place(SQUARE, 200, 0)),
    );
    for (let i = 0; i < 8; i++) await page.keyboard.press('+');
    await card(editor, 'Triangle').press('Space');
    await page.keyboard.press('Backspace');
    await expect(editor.notice).toContainText('still on the canvas');
    await expect(card(editor, 'Triangle')).toHaveCount(1);
    // Screen readers read an error out, and then hide it until the keyboard goes there.
    await editor.notice.getByRole('button', { name: 'Show them', includeHidden: true }).click();
    const { x, y, width, height } = await editor.canvasBox();
    for (const copy of [await editor.tile(0), await editor.tile(1)]) {
      expect(copy.middle.x).toBeGreaterThan(x);
      expect(copy.middle.x).toBeLessThan(x + width);
      expect(copy.middle.y).toBeGreaterThan(y);
      expect(copy.middle.y).toBeLessThan(y + height);
    }
    // Both are marked, and the square isn't.
    const areas = editor.canvas.locator('[data-group] > path');
    await expect(areas).toHaveCount(2);
  });

  test('is easy to find from one of its copies', async ({ editor, page }) => {
    const many = Array.from({ length: 9 }, (_, i) => ({ ...SQUARE, id: `square ${i}` as typeof SQUARE.id }));
    await editor.openText(designText([...many, TRIANGLE], place(TRIANGLE, 0, 0)));
    const triangle = card(editor, 'Triangle');
    await expect(triangle).not.toBeInViewport({ ratio: 0.9 });
    const { x, y } = (await editor.tile(0)).middle;
    const marked = editor.palette.locator('li', { has: page.locator('.bg-accent') });
    await page.mouse.move(x, y);
    await expect(marked).toHaveCount(1);
    await page.mouse.click(x, y);
    await expect(triangle).toBeInViewport({ ratio: 0.9 });
    await expect(marked).toHaveText(/Triangle/);
  });

  test('opens its motif when one of its copies is double clicked', async ({ editor, page }) => {
    await editor.open('girih_ii');
    const tiles = at(await editor.groups(), 0);
    const decagon = tiles.find(({ vertices }) => vertices.length === 10);
    if (!decagon) throw new Error('There is no decagon');
    await page.mouse.dblclick(decagon.middle.x, decagon.middle.y);
    await expect(page.getByRole('region', { name: 'Decagon' })).toBeVisible();
    await expect(editor.button('Undo')).toBeDisabled();
  });
});

test('a long palette is scrolled with the wheel', async ({ editor, page }) => {
  const many = Array.from({ length: 12 }, (_, i) => ({ ...SQUARE, id: `square ${i}` as typeof SQUARE.id }));
  await editor.openText(designText([...many, TRIANGLE]));
  const triangle = card(editor, 'Triangle');
  await expect(triangle).not.toBeInViewport();
  const { x, y } = (await drawnOn(card(editor, 'Square').first())).middle;
  await page.mouse.move(x, y);
  await page.mouse.wheel(0, 3000);
  await expect(triangle).toBeInViewport({ ratio: 0.9 });
});

test('the drawings stay where they are when the palette gets a scrollbar', async ({ editor }) => {
  await editor.openText(EMPTY);
  const before = (await drawnOn(card(editor, 'Decagon'))).middle.x;
  for (let i = 0; i < 6; i++) {
    await card(editor, 'Decagon').first().press('Space');
    await editor.page.keyboard.press('d');
  }
  const list = editor.palette.getByRole('list');
  expect(await list.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true);
  expect((await drawnOn(card(editor, 'Decagon').first())).middle.x).toBe(before);
});
