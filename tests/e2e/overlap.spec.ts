import { edgeIndex, tileId } from '../../src/core/brand.ts';
import type { Command } from '../../src/core/commands/command.ts';
import { contains } from '../../src/core/geometry/polygon.ts';
import { DECAGON, design, designText, place, SQUARE } from './support/designs.ts';
import type { Place } from './support/editorPage.ts';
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
    // The same goes for the outline of what is selected.
    await page.mouse.click(square.middle.x + half * 0.5, square.middle.y);
    await page.mouse.move(square.middle.x + half * 0.5, square.middle.y);
    await expect(page.getByRole('group', { name: 'Selection' })).toContainText('1 tile');
    await expect.poll(() => isBlueAt(seen)).toBe(true);
    expect(await isBlueAt(hidden)).toBe(false);
  });

  test('comes to the front when it is dragged, and goes back with Escape and undo', async ({
    editor,
    page,
  }) => {
    await editor.openText(HALF_HIDDEN);
    const sides = async () => (await editor.groups()).map((tiles) => tiles[0]?.vertices.length);
    const { middle } = await editor.tile(0);
    // Clear of the corner of the decagon.
    const from = shifted(middle, { x: 22, y: -14 });
    const to = shifted(from, { x: -60 });
    await editor.drag(from, to, {
      meanwhile: async () => {
        expect(await sides()).toEqual([10, 4]);
        await page.keyboard.press('Escape');
        expect(await sides()).toEqual([4, 10]);
      },
    });
    await editor.drag(from, to);
    expect(await sides()).toEqual([10, 4]);
    await editor.button('Undo').click();
    expect(await sides()).toEqual([4, 10]);
    expect(far((await editor.tile(0)).middle, middle)).toBeLessThan(0.01);
    await expect(editor.button('Undo')).toBeDisabled();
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
