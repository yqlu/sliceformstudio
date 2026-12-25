import { recordedScenario } from '../support/recordings.ts';
import type { EditorPage, Place } from './support/editorPage.ts';
import {
  chooseBrush,
  colorOf,
  conflictsOn,
  openStrips,
  pickedOn,
  RED,
  type StripOnScreen,
  stripsOf,
  switchTo,
  UNPAINTED,
} from './support/strips.ts';
import { expect, test } from './support/test.ts';
import { ACCENT, at, colorAt, far, shifted } from './support/tileParts.ts';

const PURPLE = 'rgb(156, 38, 176)';
const YELLOW = 'rgb(255, 235, 59)';

const cursor = (editor: EditorPage, is: 'pointer' | 'pan') =>
  expect(editor.canvas).toHaveAttribute('data-cursor', is);
const stripOf = async (editor: EditorPage, color: string): Promise<StripOnScreen> =>
  at(
    (await stripsOf(editor)).filter((strip) => strip.color === color),
    0,
  );
const undoIsPossible = (editor: EditorPage, is: boolean) =>
  is ? expect(editor.button('Undo')).toBeEnabled() : expect(editor.button('Undo')).toBeDisabled();

test.describe('with the mouse', () => {
  test('a double click paints once, and undo shows what it does under a resting mouse', async ({
    editor,
    page,
  }) => {
    await openStrips(editor, 'festival');
    const { key, on } = at(await stripsOf(editor), 20);
    await page.mouse.dblclick(on.x, on.y);
    await expect.poll(() => colorOf(editor, key)).toBe(RED);
    await page.keyboard.press('Control+z');
    await expect.poll(() => colorOf(editor, key)).toBe(UNPAINTED);
    await undoIsPossible(editor, false);
    await cursor(editor, 'pan');
    // The next move is about the next click again.
    await page.mouse.move(on.x, on.y + 1);
    await expect.poll(() => colorOf(editor, key)).toBe(RED);
    await cursor(editor, 'pointer');
    await undoIsPossible(editor, false);
    // What it shows is there already, and then a click does nothing.
    await page.keyboard.press('Control+y');
    await page.mouse.move(on.x, on.y);
    await cursor(editor, 'pan');
    await page.mouse.click(on.x, on.y);
    await page.keyboard.press('Control+z');
    await undoIsPossible(editor, false);
  });

  test('the color under a resting mouse follows the brush', async ({ editor, page }) => {
    await openStrips(editor, 'festival_colored');
    const { key, on } = await stripOf(editor, YELLOW);
    await page.mouse.move(on.x, on.y);
    await expect.poll(() => colorOf(editor, key)).toBe(RED);
    await chooseBrush(editor, '#9C26B0');
    await expect.poll(() => colorOf(editor, key)).toBe(PURPLE);
    await chooseBrush(editor, 'Not painted');
    await expect.poll(() => colorOf(editor, key)).toBe(UNPAINTED);
    await cursor(editor, 'pointer');
    // It has this one already.
    await chooseBrush(editor, 'Yellow');
    await expect.poll(() => colorOf(editor, key)).toBe(YELLOW);
    await cursor(editor, 'pan');
    await chooseBrush(editor, 'Not painted');
    await page.mouse.click(on.x, on.y);
    await undoIsPossible(editor, true);
    await page.mouse.move(1, 1);
    await expect.poll(() => colorOf(editor, key)).toBe(UNPAINTED);
  });

  test('when the view moves, the strip that comes under the mouse is marked', async ({ editor, page }) => {
    await openStrips(editor, 'festival');
    const { key, on } = at(await stripsOf(editor), 20);
    await editor.canvas.focus();
    await page.mouse.move(on.x, on.y);
    await expect.poll(() => colorOf(editor, key)).toBe(RED);
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => colorOf(editor, key)).not.toBe(RED);
    await page.keyboard.press('ArrowLeft');
    await expect.poll(() => colorOf(editor, key)).toBe(RED);
  });

  test('the wheel zooms where a strip is, and a drag from it pans', async ({ editor, page }) => {
    await openStrips(editor, 'festival');
    const { key, on } = at(await stripsOf(editor), 20);
    const zoom = await editor.zoom();
    await page.mouse.move(on.x, on.y);
    await cursor(editor, 'pointer');
    await page.mouse.wheel(0, -300);
    await expect.poll(() => editor.zoom()).toBeGreaterThan(zoom * 1.2);
    await expect.poll(() => colorOf(editor, key)).toBe(RED);
    await editor.drag(on, shifted(on, { x: 80, y: 30 }), {
      meanwhile: async () => {
        await expect.poll(() => colorOf(editor, key)).toBe(UNPAINTED);
        // It looks like a hand that holds the canvas.
        await cursor(editor, 'pan');
      },
    });
    await undoIsPossible(editor, false);
  });
});

test.describe('with fingers', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Only Chromium has fingers for tests');
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('a tap paints, one finger pans and two zoom', async ({ editor, page }) => {
    await openStrips(editor, 'festival');
    const { key, on } = at(await stripsOf(editor), 20);
    const colorsNow = async () => new Set((await stripsOf(editor)).map(({ color }) => color));
    await editor.touch([{ from: on, to: shifted(on, { x: 40, y: 30 }) }]);
    const after = at(await stripsOf(editor), 20);
    expect(far(after.on, shifted(on, { x: 40, y: 30 }))).toBeLessThan(0.5);
    expect(await colorsNow()).toEqual(new Set([UNPAINTED]));

    const zoom = await editor.zoom();
    await editor.touch([
      { from: shifted(after.on, { x: 0 }), to: shifted(after.on, { x: -40 }) },
      { from: shifted(after.on, { x: 40 }), to: shifted(after.on, { x: 80 }) },
    ]);
    await expect.poll(() => editor.zoom()).toBeGreaterThan(zoom * 1.5);
    expect(await colorsNow()).toEqual(new Set([UNPAINTED]));
    await undoIsPossible(editor, false);

    const now = at(await stripsOf(editor), 20);
    expect(now.key).toBe(key);
    // Right after a swipe, the browser takes a tap as the end of it.
    await page.waitForTimeout(500);
    await page.touchscreen.tap(now.on.x, now.on.y);
    await expect.poll(() => colorOf(editor, key)).toBe(RED);
    await undoIsPossible(editor, true);
  });

  test('a second finger that comes down in the middle of a tap makes it none', async ({ editor }) => {
    await openStrips(editor, 'festival');
    const { key, on } = at(await stripsOf(editor), 20);
    const other = shifted(on, { x: 60 });
    await editor.touch([
      { from: on, to: on },
      { from: other, to: other },
    ]);
    expect(await colorOf(editor, key)).toBe(UNPAINTED);
    await undoIsPossible(editor, false);
  });
});

test('if the strips can’t be worked out, it says so and all else goes on', async ({ editor, page }) => {
  let broken = 0;
  await page.route('**/*.js', async (route) => {
    const response = await route.fetch();
    const code = await response.text();
    const sabotaged = code.replace(/(["'`])strands of a tile\1/, () => {
      broken++;
      return '(() => { throw new Error("broken on purpose") })()';
    });
    await route.fulfill({ response, body: sabotaged });
  });
  await editor.open('festival');
  await switchTo(page, 'Strips');
  await expect(page.getByText('The strips of this design can’t be worked out.')).toBeVisible();
  expect(broken).toBe(1);
  // Whoever looks for the reason finds it there. Otherwise the test would fail at the end.
  expect(editor.complaints).toHaveLength(1);
  editor.complaints.length = 0;

  await editor.canvas.focus();
  for (const key of ['g', 'Enter', 'ArrowLeft', '0']) await page.keyboard.press(key);
  await editor.button('Show tiles').click();
  await expect(editor.palette).toBeVisible();
  const { middle } = await editor.tile(0);
  await page.mouse.click(middle.x, middle.y);
  await page.keyboard.press('d');
  await undoIsPossible(editor, true);
  editor.complaints.length = 0;
});
