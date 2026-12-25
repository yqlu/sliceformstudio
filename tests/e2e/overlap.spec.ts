import { edgeIndex, tileId } from '../../src/core/brand.ts';
import type { Command } from '../../src/core/commands/command.ts';
import { contains } from '../../src/core/geometry/polygon.ts';
import { DECAGON, design, designText, place } from './support/designs.ts';
import { expect, test } from './support/test.ts';
import { at, colorAt, GRAY } from './support/tileParts.ts';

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
