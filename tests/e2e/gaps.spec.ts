import { edgeIndex, tileDefId, tileId } from '../../src/core/brand.ts';
import type { Command } from '../../src/core/commands/command.ts';
import type { TileDef } from '../../src/core/model/tile.ts';
import { designText, place, SQUARE } from './support/designs.ts';
import type { EditorPage, Place } from './support/editorPage.ts';
import { expect, test } from './support/test.ts';
import { ACCENT, at, card, shifted } from './support/tileParts.ts';

const regular = (sides: number): TileDef => ({
  id: tileDefId(`${sides} sides`),
  shape: { kind: 'regular', sides },
  motif: { kind: 'none' },
});
const [LARGE, SMALL, OCTAGON] = [regular(18), regular(9), regular(8)];
/** Joins a new tile by its edge 0 to an edge of the tile that came as number `onto`, from 0. */
const add = ({ id }: TileDef, onto: number, edge: number): Command => ({
  kind: 'joinEdges',
  fixed: { tile: tileId(`made${2 * onto}`), edge: edgeIndex(edge, 18) },
  moving: { def: id, edge: edgeIndex(0, 18) },
});
/** An 18-gon with three nonagons on it and two more 18-gons between those. That encloses two stars with 8 sides. */
const STARS = designText(
  [LARGE, SMALL],
  place(LARGE, 0, 0),
  ...[add(SMALL, 0, 0), add(SMALL, 0, 3), add(SMALL, 0, 6), add(LARGE, 1, 6), add(LARGE, 2, 6)],
);
/** Four octagons around a square. */
const OCTAGONS = designText(
  [SQUARE, OCTAGON],
  place(OCTAGON, 0, 0),
  ...[add(OCTAGON, 0, 0), add(OCTAGON, 0, 2), add(OCTAGON, 1, 6)],
);

const bar = (editor: EditorPage) => editor.page.getByRole('group', { name: 'Selection' });
const count = async (editor: EditorPage) => (await editor.groups()).flat().length;
/** The middle of the star between two nonagons that are next to each other, which are half as far apart as they are from it. */
async function starsOf(editor: EditorPage): Promise<readonly Place[]> {
  const small = (await editor.groups()).flat().filter(({ vertices }) => vertices.length === 9);
  const between = (a: Place, b: Place) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  return [
    between(at(small, 0).middle, at(small, 1).middle),
    between(at(small, 1).middle, at(small, 2).middle),
  ];
}
/** The outlines of gaps that are marked, by their colors. */
const outlines = (editor: EditorPage) =>
  editor.canvas.locator('[data-group] > path[d*="Z"]').evaluateAll((all) =>
    all.flatMap((path) => {
      const { stroke } = getComputedStyle(path);
      const areas = (path.getAttribute('d') ?? '').split('Z').length - 1;
      return stroke === 'none' ? [] : Array.from({ length: areas }, () => stroke);
    }),
  );

test('a click on a gap selects it, and the bar fills it', async ({ editor, page }) => {
  await editor.openText(STARS);
  const [star] = await starsOf(editor);
  const { x, y } = at([star], 0) ?? { x: 0, y: 0 };
  await page.mouse.move(x, y);
  await expect.poll(async () => (await outlines(editor)).length).toBe(1);
  expect(await outlines(editor)).not.toContain(ACCENT);
  await expect(editor.canvas).toHaveAttribute('data-cursor', 'pointer');

  await page.mouse.click(x, y);
  await expect(bar(editor)).toContainText('Gap with 8 sides');
  // The other one has the same shape.
  await expect.poll(async () => (await outlines(editor)).filter((color) => color === ACCENT).length).toBe(2);
  // Under the mouse as well.
  expect(new Set(await outlines(editor))).toEqual(new Set([ACCENT]));
  expect(await count(editor)).toBe(6);
  await expect(editor.button('Undo')).toBeDisabled();

  await editor.button('Fill').click();
  await expect.poll(() => count(editor)).toBe(7);
  await expect(card(editor, '8-sided tile')).toHaveAttribute('aria-pressed', 'true');
  expect(await editor.groups()).toHaveLength(1);
  await editor.button('Undo').click();
  await expect(card(editor, '8-sided tile')).toHaveCount(0);
  await expect(editor.button('Undo')).toBeDisabled();
});

test('all gaps of one shape are filled in one step, by one tile', async ({ editor, page }) => {
  await editor.openText(STARS);
  const { x, y } = at(await starsOf(editor), 1);
  await page.mouse.click(x, y);
  await editor.button('Fill all 2').click();
  await expect.poll(() => count(editor)).toBe(8);
  await expect(card(editor, '8-sided tile')).toHaveCount(1);
  await editor.button('Undo').click();
  await expect.poll(() => count(editor)).toBe(6);
});

test('a tile of the palette is used if it has the right shape', async ({ editor, page }) => {
  await editor.openText(OCTAGONS);
  const { middle } = await editor.bounds();
  await page.mouse.click(middle.x, middle.y);
  await expect(bar(editor)).toContainText('Gap with 4 sides');
  await editor.button('Fill with a tile').click();
  await expect.poll(() => count(editor)).toBe(5);
  await expect(card(editor, 'Square')).toHaveCount(1);
  await expect(card(editor, 'Square')).toHaveAttribute('aria-pressed', 'true');
});

test('a small gap can still be hit from far away, and so can the edges around it', async ({
  editor,
  page,
}) => {
  await editor.openText(OCTAGONS);
  const { middle } = await editor.bounds();
  await page.mouse.move(middle.x, middle.y);
  await page.mouse.wheel(0, 900);
  await expect.poll(() => editor.zoom()).toBeLessThan(60);
  await page.mouse.click(middle.x, middle.y);
  await expect(bar(editor)).toContainText('Gap with 4 sides');
  const octagon = (await editor.groups()).flat().find(({ vertices }) => vertices.length === 8);
  const [edge] = [...(octagon?.edges ?? [])].sort(
    (a, b) => Math.hypot(a.x - middle.x, a.y - middle.y) - Math.hypot(b.x - middle.x, b.y - middle.y),
  );
  await page.mouse.click(edge?.x ?? 0, edge?.y ?? 0);
  await expect(bar(editor)).toContainText('compatible edge');
});

test('dragging from a gap moves the view, and a click beside the tiles lets go of it', async ({
  editor,
  page,
}) => {
  await editor.openText(OCTAGONS);
  const { middle, left, top } = await editor.bounds();
  await editor.drag(middle, shifted(middle, { x: 60, y: 30 }));
  await expect(bar(editor)).toBeEmpty();
  const now = await editor.bounds();
  expect(now.middle.x - middle.x).toBeCloseTo(60, 0);
  await page.mouse.click(now.middle.x, now.middle.y);
  await expect(bar(editor)).toContainText('Gap with 4 sides');
  await page.mouse.click(left - 30, top - 5);
  await expect(bar(editor)).toBeEmpty();
});

test('with the keyboard, F goes from gap to gap and Enter fills', async ({ editor, page }) => {
  await editor.openText(STARS);
  await editor.canvas.focus();
  await page.keyboard.press('f');
  await expect(bar(editor)).toContainText('Gap with 8 sides');
  await page.keyboard.press('f');
  await page.keyboard.press('Enter');
  await expect.poll(() => count(editor)).toBe(7);
  await page.keyboard.press('f');
  await page.keyboard.press('Shift+Enter');
  await expect.poll(() => count(editor)).toBe(8);
  await expect(card(editor, '8-sided tile')).toHaveCount(1);
  // There is none left.
  await page.keyboard.press('f');
  await expect(bar(editor)).not.toContainText('Gap');
});

test.describe('with fingers', () => {
  test.skip(({ browserName }) => browserName === 'firefox', 'Playwright has no fingers there');
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('a tap selects a gap, and another one fills it', async ({ editor, page }) => {
    await editor.openText(STARS);
    const { x, y } = at(await starsOf(editor), 0);
    await page.touchscreen.tap(x, y);
    await expect(bar(editor)).toContainText('Gap with 8 sides');
    await editor.button('Fill all 2').tap();
    await expect.poll(() => count(editor)).toBe(8);
  });
});
