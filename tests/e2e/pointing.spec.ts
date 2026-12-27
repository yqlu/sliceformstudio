import { DECAGON, designText, place, SQUARE } from './support/designs.ts';
import type { EditorPage, Place } from './support/editorPage.ts';
import { expect, test } from './support/test.ts';
import { ACCENT, at, beyond, colorAt, far, GRAY, marks, RED, shifted } from './support/tileParts.ts';

const pointAt = ({ page }: EditorPage, { x, y }: Place) => page.mouse.move(x, y);
const DESIGN = designText([SQUARE, DECAGON], place(SQUARE, 0, 0), place(DECAGON, 260, 0));

test('corners have handles, and the one under the mouse is larger', async ({ editor }) => {
  await editor.openText(DESIGN);
  const corner = at((await editor.tile(0)).vertices, 0);
  const beside = shifted(corner, { x: -6 });
  expect(await colorAt(editor, corner)).toBe(GRAY);
  expect(await colorAt(editor, beside)).not.toBe(ACCENT);
  await pointAt(editor, corner);
  await expect.poll(() => colorAt(editor, beside)).toBe(ACCENT);
  await expect(editor.canvas).toHaveAttribute('data-cursor', 'rotate');
  await pointAt(editor, beyond(await editor.tile(0), corner, 60));
  await expect.poll(() => colorAt(editor, corner)).toBe(GRAY);
});

test('an edge is thin until the mouse comes near, and then thick', async ({ editor, page }) => {
  await editor.openText(DESIGN);
  const square = await editor.tile(0);
  const edge = at(square.edges, 0);
  // To the side of the strands that meet in the middle of it.
  const onLine = shifted(edge, { x: 8 });
  const above = shifted(onLine, { y: -2 });
  expect(await colorAt(editor, above)).not.toBe(ACCENT);
  await pointAt(editor, beyond(square, edge, 9));
  await expect.poll(() => colorAt(editor, above)).toBe(ACCENT);
  // That is near enough for a click too.
  const { x, y } = beyond(square, edge, 9);
  await page.mouse.click(x, y);
  await expect(page.getByRole('group', { name: 'Selection' })).toContainText('Pick one of the marked edges');
});

test('nothing is marked while the middle button or the space bar moves the view', async ({
  editor,
  page,
}) => {
  await editor.openText(DESIGN);
  const { x, y } = at((await editor.tile(1)).edges, 0);
  const isMarked = async (is: boolean) => {
    await expect.poll(async () => (await marks(editor)).length).toBe(is ? 1 : 0);
    await expect(editor.canvas).toHaveAttribute('data-cursor', is ? 'pointer' : 'pan');
  };
  await editor.canvas.focus();
  await page.mouse.move(x, y);
  await isMarked(true);
  await page.mouse.down({ button: 'middle' });
  await page.mouse.move(x + 60, y, { steps: 5 });
  await isMarked(false);
  await page.mouse.up({ button: 'middle' });
  await isMarked(true);
  await page.keyboard.down('Space');
  await isMarked(false);
  await editor.drag({ x: x + 60, y }, { x, y });
  await isMarked(false);
  await page.keyboard.up('Space');
  await isMarked(true);
  await page.keyboard.down('Space');
  await page.mouse.move(100, y, { steps: 5 });
  await page.keyboard.up('Space');
  await isMarked(false);
});

test('pointing near a joined edge shows all joins that would be broken along with it', async ({
  editor,
  page,
}) => {
  await editor.open();
  await editor.button('Decagons').click();
  const joins = editor.canvas.locator('.stroke-edge-joined path').first();
  await expect(joins).toHaveAttribute('d', /^M/);
  const countJoins = async () => ((await joins.getAttribute('d')) ?? '').split('M').length - 1;
  const before = await countJoins();
  // The tile in the middle is joined all around, so no single edge separates anything.
  const tiles = at(await editor.groups(), 0);
  const { middle } = await editor.bounds();
  const inner = at(
    tiles.toSorted((a, b) => far(a.middle, middle) - far(b.middle, middle)),
    0,
  );
  const joined = at(inner.edges, 0);
  const near = beyond(inner, joined, 7);
  await pointAt(editor, near);
  const marked = await marks(editor);
  expect(new Set(marked.map(({ color }) => color))).toEqual(new Set([RED]));
  const red = marked.flatMap(({ edges }) => edges);
  const places = new Set(red.map(({ x, y }) => `${Math.round(x)} ${Math.round(y)}`));
  expect(places.size).toBeGreaterThan(1);
  expect(Math.min(...red.map((edge) => far(edge, joined)))).toBeLessThan(0.5);

  await page.mouse.click(near.x, near.y);
  await page.getByRole('button', { name: /^Split into/ }).click();
  await expect.poll(async () => (await editor.groups()).length).toBe(2);
  const all = editor.canvas.locator('.stroke-edge-joined path:first-child');
  const left = await all.evaluateAll((paths) =>
    paths.reduce((sum, path) => sum + (path.getAttribute('d') ?? '').split('M').length - 1, 0),
  );
  expect(before - left).toBe(places.size);
});
