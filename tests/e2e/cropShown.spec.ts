import { savedText } from '../support/savedFile.ts';
import { design, place, SQUARE } from './support/designs.ts';
import type { EditorPage, Place } from './support/editorPage.ts';
import { openStrips, stripsOf, switchTo } from './support/strips.ts';
import { expect, test } from './support/test.ts';
import { at, colorAt, far } from './support/tileParts.ts';

// How a design with a crop looks outside of the tool that makes it.

const cropSwitch = ({ page }: EditorPage) => page.getByRole('checkbox', { name: 'Crop' });
const change = (editor: EditorPage) => editor.button('Change crop');

/** The corners of the dashed line on the screen. Empty without one. */
const dashed = ({ canvas }: EditorPage): Promise<readonly Place[]> =>
  canvas.locator('[data-crop-line]').evaluateAll((paths) =>
    paths.flatMap((path) => {
      if (!(path instanceof SVGPathElement)) throw new Error('Not a path');
      const toWindow = path.getScreenCTM() ?? new DOMMatrix();
      return [...(path.getAttribute('d') ?? '').matchAll(/[ML](\S+?) ([^MLZ]+)/g)].map(([, x, y]) => {
        const corner = new DOMPoint(Number(x), Number(y)).matrixTransform(toWindow);
        return { x: corner.x, y: corner.y };
      });
    }),
  );

/** A place on a strand of the lower left tile, a dodecagon with its center on the corner of the crop, and away from its edges. */
async function onOuterStrand(editor: EditorPage): Promise<Place> {
  const tiles = (await editor.groups()).flat();
  const corner = tiles.reduce((a, b) => (b.middle.y - b.middle.x > a.middle.y - a.middle.x ? b : a));
  const strands = at(await editor.strands(), tiles.indexOf(corner));
  const { x, y } = corner.middle;
  const outer = strands
    .flatMap((strand) => strand.slice(1).map((end, i) => ({ end, start: at(strand, i) })))
    .map(({ start, end }) => ({ x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 }))
    .filter((middle) => middle.x < x - 10 && middle.y > y + 10);
  return outer.reduce((a, b) => (far(b, corner.middle) < far(a, corner.middle) ? b : a));
}
const WHITE = 'rgb(255, 255, 255)';

test('the motif ends at a dashed line through the centers of the outer tiles', async ({ editor, page }) => {
  await editor.open('festival');
  await expect(page.getByText('Outside the dashed line, the motif is cropped away')).toBeVisible();
  const corners = await dashed(editor);
  expect(corners).toHaveLength(4);
  const middles = (await editor.groups()).flat().map(({ middle }) => middle);
  for (const corner of corners) {
    expect(Math.min(...middles.map((middle) => far(middle, corner)))).toBeLessThan(0.5);
  }
  const outside = await onOuterStrand(editor);
  expect(await colorAt(editor, outside)).toBe(WHITE);

  // The switch brings all of it back, and stays under the pointer.
  await cropSwitch(editor).click();
  await expect(page.getByText('The crop is turned off')).toBeVisible();
  expect(await dashed(editor)).toEqual([]);
  expect(await colorAt(editor, outside)).not.toBe(WHITE);
  await page.mouse.down();
  await page.mouse.up();
  await expect(cropSwitch(editor)).toBeChecked();
  expect(await dashed(editor)).toEqual(corners);
  // As if nobody had touched it.
  await expect(editor.button('Undo')).toHaveAttribute('aria-disabled', 'true');
});

test('tiles beyond the dashed line can still be joined, broken off and moved', async ({ editor }) => {
  await editor.open('festival');
  const corners = await dashed(editor);
  const [tiles] = await editor.groups();
  const outermost = (tiles ?? []).reduce((a, b) =>
    b.middle.x + b.middle.y > a.middle.x + a.middle.y ? b : a,
  );
  // By its edge to a tile beside it, which is on the crop line or beyond.
  const edges = (tiles ?? []).filter((tile) => tile !== outermost).flatMap((tile) => tile.edges);
  const shared = outermost.edges.filter((edge) => edges.some((other) => far(edge, other) < 0.5));
  await editor.page.mouse.click(at(shared, 0).x, at(shared, 0).y);
  await expect.poll(async () => (await editor.groups()).length).toBe(2);
  // Both parts keep the same square. The one that is broken off is a little apart, so that people can see it.
  const both = await dashed(editor);
  expect(both).toHaveLength(8);
  for (const corner of both) expect(Math.min(...corners.map((other) => far(corner, other)))).toBeLessThan(15);

  // A part takes its square along.
  const { middle } = outermost;
  const away = { x: middle.x + 120, y: middle.y };
  await editor.drag({ x: middle.x + 20, y: middle.y + 25 }, { x: away.x + 20, y: away.y + 25 });
  const moved = await dashed(editor);
  expect(moved.filter((corner) => Math.min(...corners.map((other) => far(corner, other))) > 100)).not.toEqual(
    [],
  );
});

test('without a crop, there is nothing to say', async ({ editor }) => {
  await editor.openText(savedText(design([SQUARE], place(SQUARE, 0, 0))));
  await expect(editor.button('Crop')).toBeVisible();
  await expect(change(editor)).toBeHidden();
  await switchTo(editor.page, 'Strips');
  await expect(editor.page.getByRole('region', { name: 'Colors' })).toBeVisible();
  await expect(cropSwitch(editor)).toBeHidden();
});

test('"Change crop" opens the tool', async ({ editor, page }) => {
  await editor.open('festival');
  await change(editor).click();
  await expect(page.getByRole('region', { name: 'Crop', exact: true })).toBeVisible();
});

test('strips are shown with and without the crop, and counted both ways', async ({ editor, page }) => {
  await openStrips(editor, 'festival');
  const help = (text: string) => page.getByText(text, { exact: true });
  await expect(help('50 strips. Without the crop there are 78.')).toBeVisible();
  expect(await stripsOf(editor)).toHaveLength(50);
  await cropSwitch(editor).click();
  await expect(help('78 strips. With the crop there are 50.')).toBeVisible();
  expect(await stripsOf(editor)).toHaveLength(78);
  // With the keyboard.
  await cropSwitch(editor).focus();
  await page.keyboard.press('Space');
  await expect(help('50 strips. Without the crop there are 78.')).toBeVisible();
  // Tiles show the same.
  await cropSwitch(editor).click();
  await switchTo(page, 'Tiles');
  await expect(cropSwitch(editor)).not.toBeChecked();
});

test.describe('on a phone', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Only Chromium can pretend to be a phone');
  test.use({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });

  test('the line about the crop makes room for what is selected', async ({ editor, page }) => {
    await editor.open('festival');
    await expect(page.getByText('Cropped at the dashed line')).toBeVisible();
    await cropSwitch(editor).tap();
    await expect(cropSwitch(editor)).not.toBeChecked();
    const { middle } = await editor.tile(0, 20);
    await page.touchscreen.tap(middle.x, middle.y);
    await expect(page.getByRole('group', { name: 'Selection' })).toBeVisible();
    await expect(cropSwitch(editor)).toBeHidden();
  });
});
