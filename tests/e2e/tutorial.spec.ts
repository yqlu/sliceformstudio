import type { Page } from '@playwright/test';
import { ColorList } from './support/colorList.ts';
import type { EditorPage } from './support/editorPage.ts';
import { downloadBy } from './support/files.ts';
import { MotifPanel } from './support/motifPanel.ts';
import { askedElsewhere } from './support/site.ts';
import { stripsOf, switchTo } from './support/strips.ts';
import { expect, test } from './support/test.ts';
import { ACCENT, at, card, far, marks, middlesOf, RED, shifted } from './support/tileParts.ts';
import {
  edgeTowards,
  firstColumn,
  joinFromPalette,
  joinLooseTiles,
  setOctagon,
  setSquare,
  stripsByDirection,
  takeTilesOut,
} from './support/tutorial.ts';

/** What each step has in quotes, and what it calls the buttons without text. */
function namesInSteps(page: Page): Promise<readonly (readonly string[])[]> {
  return page.locator('section:has(h3)').evaluateAll((steps) =>
    steps.map((step) => {
      const text = [...step.querySelectorAll('p')].map((paragraph) => {
        const copy = paragraph.cloneNode(true) as HTMLElement;
        for (const icon of copy.querySelectorAll('[role=img]'))
          icon.replaceWith(`“${icon.getAttribute('aria-label')}”`);
        return copy.textContent;
      });
      return [...text.join(' ').matchAll(/“([^”]+)”/g)].map(([, name = '']) => name);
    }),
  );
}

const sidesOf = async (editor: EditorPage) =>
  (await editor.groups()).map((tiles) => tiles.map(({ vertices }) => vertices.length));
const count = (sides: readonly number[], wanted: number) => sides.filter((side) => side === wanted).length;
/** The colors of all lines that are marked on the canvas. */
const colorsOn = async (editor: EditorPage) => new Set((await marks(editor)).map(({ color }) => color));

// If something here no longer works, the text and the pictures of the tutorial need the same change as this test.
test('all steps of the tutorial work as it says', async ({ editor, page }) => {
  test.slow();
  await page.goto('/tutorial.html');
  await expect(page.locator('section h3')).toHaveCount(10);
  const says = await namesInSteps(page);
  const panel = new MotifPanel(editor);
  const colors = new ColorList(editor);

  await test.step('1: starting options', async () => {
    expect(says[0]).toEqual(['Octagons and squares']);
    await page.getByRole('link', { name: 'the app' }).first().click();
    const options = page.getByRole('main').getByRole('listitem');
    await expect(options.nth(3)).toHaveText('Octagons and squares');
    await editor.button('Octagons and squares').click();
    await expect.poll(() => sidesOf(editor)).toHaveLength(1);
    const sides = at(await sidesOf(editor), 0);
    expect([count(sides, 8), count(sides, 4), sides.length]).toEqual([9, 4, 13]);
  });

  await test.step('2: populating the canvas', async () => {
    expect(says[1]).toEqual(['palette', 'canvas']);
    const tiling = await editor.bounds();
    await takeTilesOut(editor);
    expect((await sidesOf(editor)).slice(1)).toEqual([[8], [4]]);
    // There is enough room for them.
    const loose = (await editor.groups()).slice(1).flat();
    const xs = loose.flatMap(({ vertices }) => vertices.map(({ x }) => x));
    expect(Math.min(...xs)).toBeGreaterThan((await editor.canvasBox()).x);
    expect(Math.max(...xs)).toBeLessThan(tiling.left);
  });

  await test.step('3: joining tiles', async () => {
    expect(says[2]).toEqual(['Undo']);
    const column = await firstColumn(editor);
    const join = edgeTowards(at(column, 0), 180);
    // The edges glow while one is dragged.
    const held = edgeTowards(at((await editor.groups()).slice(1).flat(), 0), 0);
    await editor.drag(held, shifted(held, { x: 10, y: -10 }), {
      meanwhile: async () => expect(await colorsOn(editor)).toContain(ACCENT),
    });

    await joinLooseTiles(editor, column);
    expect((await sidesOf(editor)).map(({ length }) => length)).toEqual([15]);
    const green = await middlesOf(editor.canvas.locator('.stroke-edge-joined path:first-child'));
    expect(Math.min(...green.map((edge) => far(edge, join)))).toBeLessThan(1);
    await joinFromPalette(editor, column);
    const sides = at(await sidesOf(editor), 0);
    expect([count(sides, 8), count(sides, 4), sides.length]).toEqual([12, 6, 18]);

    await page.mouse.move(join.x, join.y);
    await expect.poll(() => colorsOn(editor)).toContain(RED);
    await page.mouse.click(join.x, join.y);
    expect((await sidesOf(editor)).map(({ length }) => length).sort()).toEqual([1, 17]);
    await editor.button('Undo').click();
    expect((await sidesOf(editor)).map(({ length }) => length)).toEqual([18]);
  });

  await test.step('4: canvas control', async () => {
    expect(says[3]).toEqual(['Zoom to fit']);
    const before = await editor.bounds();
    await editor.drag(shifted(before.middle, { x: 20 }), shifted(before.middle, { x: 50, y: 30 }));
    const moved = await editor.bounds();
    expect(moved.left).toBeCloseTo(before.left + 30, 0);
    expect(moved.top).toBeCloseTo(before.top + 30, 0);

    const corners = at(await editor.groups(), 0).flatMap(({ vertices }) => vertices);
    const vertex = corners.reduce((best, corner) => (corner.y < best.y ? corner : best));
    await editor.drag(vertex, shifted(vertex, { x: 80, y: 40 }));
    const turned = at(await editor.groups(), 0).flatMap(({ vertices }) => vertices);
    expect(far(at(turned, 0), at(corners, 0))).toBeGreaterThan(10);
    await editor.button('Undo').click();
    expect((await editor.bounds()).left).toBeCloseTo(moved.left, 0);

    const { x, y } = await editor.canvasBox();
    await editor.drag({ x: x + 20, y: y + 20 }, { x: x + 60, y: y + 60 });
    expect((await editor.bounds()).left).toBeCloseTo(moved.left + 40, 0);
    const zoom = await editor.zoom();
    await page.mouse.wheel(0, -200);
    await expect.poll(() => editor.zoom()).toBeGreaterThan(zoom);
    await editor.zoomButton.click();
    await expect.poll(() => editor.zoom()).toBe(100);
    await editor.button('Zoom to fit').click();
    const [all, canvas] = [await editor.bounds(), await editor.canvasBox()];
    expect(far(all.middle, canvas.middle)).toBeLessThan(2);
  });

  await test.step('5: editing patterns', async () => {
    expect(says[4]).toEqual(['Edit the motif', 'Star', 'Angle', 'Depth', 'Apply', 'Inferred', 'Apply']);
    /** How many corners the lines in the octagons have, with both ends. */
    const cornersInOctagons = async () => {
      const tiles = (await editor.groups()).flat();
      const strands = (await editor.strands()).filter((_, i) => tiles[i]?.vertices.length === 8);
      return new Set(strands.flat().map(({ length }) => length));
    };
    expect(await cornersInOctagons()).toEqual(new Set([3]));

    await editor.button('Edit the motif of the octagon').click();
    await expect(panel.motif('Star')).toBeChecked();
    const thumb = await panel.slider('Angle').boundingBox();
    if (!thumb) throw new Error('There is no slider');
    const from = { x: thumb.x + thumb.width / 2, y: thumb.y + thumb.height / 2 };
    await editor.drag(from, shifted(from, { x: -40 }));
    expect(Number(await panel.field('Angle').inputValue())).toBeLessThan(75);
    await panel.cancel.click();

    await setOctagon(editor);
    await panel.apply.click();
    expect(await cornersInOctagons()).toEqual(new Set([2]));
    await setSquare(editor);
    await panel.apply.click();
    await expect(card(editor, 'Square')).toHaveAccessibleName('Square, Inferred');
    await expect(card(editor, 'Octagon')).toHaveAccessibleName('Octagon, Star');
  });

  await test.step('6: tracing strips', async () => {
    expect(says[5]).toEqual(['Strips', 'Tiles']);
    await switchTo(page, 'Strips');
    await expect(editor.canvas.locator('path[data-strip]')).toHaveCount(38);
    await switchTo(page, 'Tiles');
    await expect(editor.palette).toBeVisible();
    await switchTo(page, 'Strips');
    await expect(editor.canvas.locator('path[data-strip]')).toHaveCount(38);
  });

  await test.step('7: assigning colors', async () => {
    expect(says[6]).toEqual(['Paint', 'Other color']);
    const { sideways, upright } = await stripsByDirection(editor);
    expect([sideways.length, upright.length]).toEqual([18, 20]);
    for (const { on } of sideways) await page.mouse.click(on.x, on.y);
    await editor.button('Other color').click();
    await colors.swatch('Blue').click();
    for (const { on } of upright) await page.mouse.click(on.x, on.y);
    expect(await colors.counts()).toEqual(['Red, 18 strips', 'Blue, 20 strips', 'Not painted, no strips']);
  });

  await test.step('8: export image', async () => {
    expect(says[7]).toEqual(['Save picture', 'Save', 'Save']);
    const dialog = page.getByRole('dialog', { name: 'Save picture' });
    for (const [format, file] of [
      [/^Medium PNG/, 'Octagons and squares.png'],
      [/^SVG/, 'Octagons and squares.svg'],
    ] as const) {
      await editor.button('Save picture').click();
      await dialog.getByRole('radio', { name: format }).click();
      const save = () => dialog.getByRole('button', { name: 'Save', exact: true }).click();
      expect((await downloadBy(page, save)).name).toBe(file);
      await expect(dialog).toHaveCount(0);
    }

    // The browser keeps it, and a file can be made of it.
    const other = await page.context().newPage();
    await other.goto('/app.html');
    const designs = other.getByRole('main').getByRole('button', { name: /^Octagons and squares/ });
    await expect(designs).toHaveText(['Octagons and squaresOpen in another tab', 'Octagons and squares']);
    await other.close();
    expect((await downloadBy(page, () => editor.button('Save').click())).name).toBe(
      'Octagons and squares.slfm',
    );
  });

  await test.step('9: exporting strip templates', async () => {
    expect(says[8]).toEqual(['Cutting template', 'Sheet', 'A4', 'Download', 'Take the color off']);
    const dialog = page.getByRole('dialog', { name: /^Cutting template: / });
    for (const [color, strips] of [
      ['Red', 18],
      ['Blue', 20],
    ] as const) {
      await colors.scissors(color).click();
      await dialog.getByRole('combobox', { name: 'Sheet' }).selectOption('A4');
      await expect(dialog.getByRole('status')).toHaveText(`All ${strips} strips fit on the sheet.`);
      const save = () => dialog.getByRole('button', { name: 'Download' }).click();
      const { name, text } = await downloadBy(page, save);
      expect(name).toBe(`Octagons and squares_${color.toLowerCase()}.svg`);
      expect(text).toContain('<svg');
      await expect(dialog).toHaveCount(0);
    }

    await colors.caret('Blue').click();
    const [strip = 0] = at((await colors.listed()).slice(1), 0)
      .slice(1)
      .map(Number);
    await colors.lift(strip);
    await colors.over(colors.brush('Red'));
    await page.mouse.up();
    await expect(colors.brush('Red')).toHaveAccessibleName('Red, 19 strips');
    await colors.caret('Red').click();
    await colors.cross(strip).click();
    expect(await colors.counts()).toEqual(['Red, 18 strips', 'Blue, 19 strips', 'Not painted, 1 strip']);
    expect((await stripsOf(editor)).length).toBe(38);
  });
});

test('nothing comes from YouTube before someone plays the video', async ({ page }) => {
  await page.route(/youtube/, (route) => route.fulfill({ contentType: 'text/html', body: '' }));
  const elsewhere = askedElsewhere(page);
  await page.goto('/tutorial.html');
  const link = page.getByRole('link', { name: 'Introduction to Sliceform Studio' });
  await expect(link).toHaveAttribute('href', 'https://www.youtube.com/watch?v=6A_qLrI-wOE');
  await page.waitForLoadState('networkidle');
  expect(elsewhere).toEqual([]);

  const { width, height } = (await link.boundingBox()) ?? {};
  await link.press('Enter');
  const video = page.getByTitle('Introduction to Sliceform Studio');
  await expect(video).toBeFocused();
  // The text below it stays where it was.
  expect(await video.boundingBox()).toMatchObject({ width, height });
  await expect
    .poll(() => elsewhere)
    .toEqual(['https://www.youtube-nocookie.com/embed/6A_qLrI-wOE?autoplay=1']);
});

for (const hasMotion of [true, false]) {
  test.describe(hasMotion ? 'normally' : 'with reduced motion', () => {
    test.use({ hasMotion });

    test(`clips ${hasMotion ? 'start when they come into view' : 'wait until someone starts them'}`, async ({
      page,
    }) => {
      await page.goto('/tutorial.html');
      const clip = page.locator('video').first();
      await clip.scrollIntoViewIfNeeded();
      const time = () => clip.evaluate((video: HTMLVideoElement) => video.currentTime);
      if (hasMotion) await expect.poll(time).toBeGreaterThan(0.2);
      else {
        await page.waitForTimeout(500);
        expect(await time()).toBe(0);
      }
    });
  });
}
