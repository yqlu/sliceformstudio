import { edgeIndex, tileId } from '../../src/core/brand.ts';
import type { Command } from '../../src/core/commands/command.ts';
import { typedTileDef } from '../../src/core/typed/newTileDef.ts';
import { designText, NONAGON, OCTADECAGON, place, STAR, TRIANGLE } from './support/designs.ts';
import type { EditorPage, Place } from './support/editorPage.ts';
import { expect, test } from './support/test.ts';
import { at, card, drawnOn, far, marks, middlesOf, shifted } from './support/tileParts.ts';

/** Around a gap that only a star fits into, and the star next to it. */
function ringAndStar(): string {
  const add = (tile: number, def: typeof STAR, sides: number): Command => ({
    kind: 'joinEdges',
    fixed: { tile: tileId(`made${tile}`), edge: edgeIndex(0, 18) },
    moving: { def: def.id, edge: edgeIndex(3, sides) },
  });
  return designText(
    [NONAGON, OCTADECAGON, STAR],
    place(OCTADECAGON, 0, 0),
    add(0, NONAGON, 9),
    add(2, OCTADECAGON, 18),
    add(4, NONAGON, 9),
    place(STAR, 420, 420),
  );
}

const bar = (editor: EditorPage) => editor.page.getByRole('group', { name: 'Selection' });
const sizes = async (editor: EditorPage) => (await editor.groups()).map((tiles) => tiles.length);

/** The middles of the eight edges of the gap: those of each tile that are the nearest to the middle of all. */
async function gapEdges(editor: EditorPage): Promise<readonly Place[]> {
  const ring = (await editor.groups()).find(({ length }) => length === 4) ?? [];
  expect(ring).toHaveLength(4);
  const middle = {
    x: ring.reduce((sum, tile) => sum + tile.middle.x, 0) / 4,
    y: ring.reduce((sum, tile) => sum + tile.middle.y, 0) / 4,
  };
  return ring.flatMap(({ edges }) => {
    const free = edges.filter(
      (edge) => ring.flatMap((tile) => tile.edges).filter((other) => far(edge, other) < 0.5).length === 1,
    );
    return free.toSorted((a, b) => far(a, middle) - far(b, middle)).slice(0, 2);
  });
}
/** Which of these edges are marked. */
async function marked(editor: EditorPage, edges: readonly Place[]): Promise<readonly boolean[]> {
  const all = (await marks(editor)).flatMap((mark) => mark.edges);
  return edges.map((edge) => all.some((other) => far(edge, other) < 0.5));
}
const count = async (editor: EditorPage, edges: readonly Place[]) =>
  (await marked(editor, edges)).filter(Boolean).length;
const starEdge = async (editor: EditorPage) => at((await editor.tileWith(8)).edges, 0);

test.beforeEach(async ({ editor }) => {
  await editor.openText(ringAndStar());
});

test('a picked edge marks only those where no tiles would overlap', async ({ editor, page }) => {
  const gap = await gapEdges(editor);
  const picked = await starEdge(editor);
  await page.mouse.click(picked.x, picked.y);
  await expect(bar(editor)).toContainText('Pick one of the marked edges');
  await expect.poll(() => count(editor, gap)).toBe(2);
  const fitting = at(gap, (await marked(editor, gap)).indexOf(true));
  await page.mouse.click(fitting.x, fitting.y);
  await expect.poll(() => sizes(editor)).toEqual([5]);
});

test('a click on another one says why it can’t be joined, and the edge goes on waiting', async ({
  editor,
  page,
}) => {
  const gap = await gapEdges(editor);
  const picked = await starEdge(editor);
  await page.mouse.click(picked.x, picked.y);
  await expect.poll(() => count(editor, gap)).toBe(2);
  const wrong = at(gap, (await marked(editor, gap)).indexOf(false));
  await page.mouse.click(wrong.x, wrong.y);
  const messages = page.getByRole('region', { name: 'Notifications' });
  await expect(messages).toContainText('These edges can’t be joined because tiles would overlap.');
  expect((await sizes(editor)).toSorted()).toEqual([1, 4]);
  await expect(bar(editor)).toContainText('Pick one of the marked edges');
});

test('a star that is dropped at a wrong edge isn’t joined, and at a right one it is', async ({ editor }) => {
  const gap = await gapEdges(editor);
  const from = await starEdge(editor);
  let fits: readonly boolean[] = [];
  await editor.drag(from, shifted(from, { x: 30, y: 30 }), {
    meanwhile: async () => {
      await expect.poll(() => count(editor, gap)).toBe(2);
      fits = await marked(editor, gap);
    },
  });
  await editor.drag(await starEdge(editor), at(gap, fits.indexOf(false)));
  expect((await sizes(editor)).toSorted()).toEqual([1, 4]);
  await editor.drag(await starEdge(editor), at(gap, fits.indexOf(true)));
  await expect.poll(() => sizes(editor)).toEqual([5]);
});

test('an edge in the palette marks the same ones, and the other way round', async ({ editor, page }) => {
  const gap = await gapEdges(editor);
  const star = card(editor, '8-sided tile');
  const onCard = at((await drawnOn(star)).edges, 0);
  await page.mouse.click(onCard.x, onCard.y);
  await expect.poll(() => count(editor, gap)).toBe(2);
  await page.keyboard.press('Escape');

  const edge = at(gap, 0);
  await page.mouse.click(edge.x, edge.y);
  // On the card, two of its eight edges fit into the gap.
  const fitting = star.locator('svg path[class*="stroke-accent"]');
  await expect.poll(async () => (await middlesOf(fitting)).length).toBe(2);
});

test('“Let tiles overlap” offers all of them', async ({ editor, page }) => {
  const gap = await gapEdges(editor);
  await editor.button('More options').click();
  const overlapping = page.getByRole('menuitemcheckbox', { name: 'Let tiles overlap' });
  await expect(overlapping).toHaveAttribute('aria-checked', 'false');
  await overlapping.click();
  await page.keyboard.press('Escape');
  const picked = await starEdge(editor);
  await page.mouse.click(picked.x, picked.y);
  await expect.poll(() => count(editor, gap)).toBe(8);
  const edge = at(gap, 0);
  await page.mouse.click(edge.x, edge.y);
  await expect.poll(async () => (await editor.groups()).flat().length).toBe(5);
});

test('a tile that is thousands of times as long as the others does no harm', async ({ editor, page }) => {
  const long = typedTileDef({ lengths: '[5000,1,5000,1]', angles: '' }, () => 'long');
  if (!long.ok) throw new Error('It can’t be typed');
  await editor.openText(designText([TRIANGLE, long.value], place(TRIANGLE, 0, 0)));
  const edge = at((await editor.tile(0)).edges, 0);
  await page.mouse.click(edge.x, edge.y);
  await expect(bar(editor)).toContainText('No compatible edge on the canvas found');
  // Its two short sides fit.
  const fitting = card(editor, '4-sided tile').locator('svg path[class*="stroke-accent"]');
  await expect(fitting).toHaveCount(2);
});
