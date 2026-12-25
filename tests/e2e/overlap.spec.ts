import { edgeIndex, tileId } from '../../src/core/brand.ts';
import type { Command } from '../../src/core/commands/command.ts';
import { contains } from '../../src/core/geometry/polygon.ts';
import { DECAGON, design, designText, place, SQUARE } from './support/designs.ts';
import type { EditorPage, Place, TileOnScreen } from './support/editorPage.ts';
import { expect, test } from './support/test.ts';
import { ACCENT, at, colorAt, far, GRAY, marks, shifted } from './support/tileParts.ts';

/** Three decagons around a corner need more than a full turn, so the last one covers a part of the second. */
function crowded(): string {
  const commands: Command[] = [place(DECAGON, 0, 0), place(DECAGON, 400, 0), place(DECAGON, 800, 0)];
  const tiles = design([DECAGON], ...commands).groups.map(({ tiles: [first] }) => first?.id ?? '');
  const edge = (tile: number, number: number) => ({
    tile: tileId(at(tiles, tile)),
    edge: edgeIndex(number, 10),
  });
  const join = (tile: number, onto: number): Command => ({
    kind: 'joinEdges',
    fixed: edge(0, onto),
    moving: edge(tile, 0),
    planar: true,
  });
  return designText([DECAGON], ...commands, join(1, 0), join(2, 1));
}

test('a tile that overlaps another one covers it, with its corners and strands', async ({ editor, page }) => {
  await editor.openText(crowded());
  const tiles = (await editor.groups()).flat();
  expect(await editor.groups()).toHaveLength(1);
  expect(tiles).toHaveLength(3);
  const [, below, above] = tiles;
  if (!below || !above) throw new Error('A tile is missing');
  const hidden = below.vertices.filter((corner) => contains(above.vertices, corner));
  const seen = above.vertices.filter((corner) => contains(below.vertices, corner));
  expect(hidden.length).toBeGreaterThan(0);
  expect(seen.length).toBeGreaterThan(0);
  for (const corner of hidden) expect(await colorAt(editor, corner)).not.toBe(GRAY);
  for (const corner of seen) expect(await colorAt(editor, corner)).toBe(GRAY);
  // What can't be seen can't be grabbed either.
  const { x, y } = at(hidden, 0);
  await page.mouse.move(x, y);
  await expect(editor.canvas).not.toHaveAttribute('data-cursor', 'rotate');
  await page.mouse.click(above.middle.x, above.middle.y);
  await expect(page.getByRole('group', { name: 'Selection' })).toContainText('Group of 3 tiles');
});

const sidesOf = async (editor: EditorPage) =>
  (await editor.groups()).map((tiles) => tiles[0]?.vertices.length);

test('what is dragged hides the edge that it would be joined to', async ({ editor, page }) => {
  await editor.openText(
    designText([SQUARE, DECAGON], place(SQUARE, 0, 0), place(SQUARE, 150, 0), place(DECAGON, 75, 200)),
  );
  const leftOf = (tile: TileOnScreen) =>
    at(
      tile.edges.toSorted((a, b) => a.x - b.x),
      0,
    );
  const [moving, fixed] = [await editor.tile(0), await editor.tile(1)];
  const target = leftOf(fixed);
  // Held by its left edge, it lies over the left edge of the other one. Strands meet in the middle of edges.
  const to = shifted(target, { x: -7 });
  const beside = { y: 15 };
  await editor.drag(leftOf(moving), to, {
    meanwhile: async () => {
      await expect.poll(() => colorAt(editor, shifted(to, beside))).toBe(ACCENT);
      expect(await colorAt(editor, shifted(target, beside))).not.toBe(ACCENT);
      const marked = (await marks(editor))
        .filter(({ color }) => color === ACCENT)
        .flatMap(({ edges }) => edges);
      expect(Math.min(...marked.map((edge) => far(edge, target)))).toBeLessThan(0.01);
    },
  });
  // The new group is in front, and breaking it puts the smaller part there.
  expect((await editor.groups()).map((tiles) => tiles.length)).toEqual([1, 2]);
  await page.mouse.move(to.x - 100, to.y - 100);
  await page.mouse.click(target.x, target.y);
  await expect.poll(async () => (await editor.groups()).length).toBe(3);
  expect((await sidesOf(editor))[0]).toBe(10);
});

test('the smaller part of what someone breaks is in front', async ({ editor, page }) => {
  await editor.open('girih_ii');
  const tiles = at(await editor.groups(), 0);
  const { left } = await editor.bounds();
  // A tile at the left end, and an edge that it shares.
  const outer = at(
    tiles.toSorted((a, b) => a.middle.x - left - (b.middle.x - left)),
    0,
  );
  const others = tiles.filter((tile) => tile !== outer).flatMap(({ edges }) => edges);
  const joined = outer.edges.find((edge) => others.some((other) => far(edge, other) < 0.5));
  if (!joined) throw new Error('It isn’t joined');
  await page.mouse.click(joined.x, joined.y);
  await expect.poll(async () => (await editor.groups()).length).toBe(2);
  const sizes = (await editor.groups()).map((group) => group.length);
  expect(sizes[1]).toBeLessThan(sizes[0] ?? 0);
});

test.describe('a tile that is partly under another group', () => {
  // The decagon covers the left half of the square.
  const HALF_HIDDEN = designText([SQUARE, DECAGON], place(SQUARE, 0, 0), place(DECAGON, -77, 0));

  test('has highlights only where it can be seen', async ({ editor, page }) => {
    await editor.openText(HALF_HIDDEN);
    const [square, decagon] = (await editor.groups()).flat();
    if (!square || !decagon) throw new Error('A tile is missing');
    const top = square.edges.toSorted((a, b) => a.y - b.y)[0];
    if (!top) throw new Error('There is no edge');
    const half = far(top, square.middle);
    const [seen, hidden] = [shifted(top, { x: half * 0.5 }), shifted(top, { x: -half * 0.6 })];
    expect(contains(decagon.vertices, hidden)).toBe(true);
    expect(contains(decagon.vertices, seen)).toBe(false);
    // Something see-through on top can change it a little.
    const isBlueAt = async (place: Place) => {
      const parts = (color: string) => [...color.matchAll(/\d+/g)].map(Number);
      const accent = parts(ACCENT);
      return parts(await colorAt(editor, place)).every((part, i) => Math.abs(part - (accent[i] ?? 0)) < 5);
    };
    await page.mouse.move(seen.x, seen.y);
    await expect.poll(() => isBlueAt(seen)).toBe(true);
    expect(await isBlueAt(hidden)).toBe(false);
  });

  test('comes to the front as soon as it is pressed, and stays there', async ({ editor, page }) => {
    await editor.openText(HALF_HIDDEN);
    const { middle } = await editor.tile(0);
    // Clear of the corner of the decagon.
    const from = shifted(middle, { x: 22, y: -14 });
    const to = shifted(from, { x: -60 });
    expect(await sidesOf(editor)).toEqual([4, 10]);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await expect.poll(() => sidesOf(editor)).toEqual([10, 4]);
    await page.mouse.up();
    expect(await sidesOf(editor)).toEqual([10, 4]);
    // That is nothing to undo or to save.
    await expect(editor.button('Undo')).toBeDisabled();
    await expect(page.getByRole('banner')).not.toContainText(/Not saved|Kept in this browser/);

    await editor.drag(from, to, { meanwhile: () => page.keyboard.press('Escape') });
    expect(far((await editor.tileWith(4)).middle, middle)).toBeLessThan(0.01);
    await editor.drag(from, to);
    expect(await sidesOf(editor)).toEqual([10, 4]);
    await editor.button('Undo').click();
    expect(await sidesOf(editor)).toEqual([10, 4]);
    expect(far((await editor.tileWith(4)).middle, middle)).toBeLessThan(0.01);
    await expect(editor.button('Undo')).toBeDisabled();

    const decagon = await editor.tileWith(10);
    await page.mouse.click(decagon.middle.x, decagon.middle.y);
    expect(await sidesOf(editor)).toEqual([4, 10]);
  });

  test('can’t be joined by an edge that nobody sees', async ({ editor, page }) => {
    await editor.openText(
      designText([SQUARE, DECAGON], place(SQUARE, 0, 0), place(DECAGON, -77, 0), place(SQUARE, 200, 0)),
    );
    const [square, , other] = (await editor.groups()).flat();
    if (!square || !other) throw new Error('A tile is missing');
    const picked = at(other.edges, 0);
    await page.mouse.click(picked.x, picked.y);
    const left = square.edges.toSorted((a, b) => a.x - b.x)[0];
    if (!left) throw new Error('There is no edge');
    await page.mouse.move(left.x, left.y);
    const strong = (await marks(editor)).filter(({ color }) => color === ACCENT);
    expect(strong.flatMap(({ edges }) => edges).every((edge) => far(edge, left) > 1)).toBe(true);
    await page.mouse.click(left.x, left.y);
    expect(await editor.groups()).toHaveLength(3);
  });
});
