import { recordedScenario } from '../support/recordings.ts';
import type { EditorPage, Place } from './support/editorPage.ts';
import {
  chooseBrush,
  colorOf,
  conflictsOn,
  cornersOf,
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
const GRAY = 'rgb(220, 220, 220)';
const YELLOW = 'rgb(255, 235, 59)';

const cursor = (editor: EditorPage, is: 'pointer' | 'pan') =>
  expect(editor.canvas).toHaveAttribute('data-cursor', is);
const said = (editor: EditorPage) => editor.page.locator('p.sr-only[aria-live]');
const stripOf = async (editor: EditorPage, color: string): Promise<StripOnScreen> =>
  at(
    (await stripsOf(editor)).filter((strip) => strip.color === color),
    0,
  );
const undoIsPossible = (editor: EditorPage, is: boolean) =>
  is ? expect(editor.button('Undo')).toBeEnabled() : expect(editor.button('Undo')).toBeDisabled();

/** A strip and its arch that cross twice, and others so that only one of the two crossings can work. */
const conflictText = (): string => {
  const { designs } = recordedScenario<{
    readonly designs: readonly { readonly name: string; readonly input: string }[];
  }>('over-under');
  return designs.find(({ name }) => name === 'evenAgainstEven')?.input ?? '';
};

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
    await chooseBrush(editor, 'Purple');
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

  test('the middle button and the space bar pan without a preview', async ({ editor, page }) => {
    await openStrips(editor, 'festival');
    const { key, on } = at(await stripsOf(editor), 20);
    const is = async (color: string, looks: 'pointer' | 'pan') => {
      await expect.poll(() => colorOf(editor, key)).toBe(color);
      await cursor(editor, looks);
    };
    await editor.canvas.focus();
    await page.mouse.move(on.x, on.y);
    await is(RED, 'pointer');
    await page.mouse.down({ button: 'middle' });
    await is(UNPAINTED, 'pan');
    await page.mouse.move(on.x + 60, on.y + 20, { steps: 5 });
    await is(UNPAINTED, 'pan');
    await page.mouse.up({ button: 'middle' });
    await is(RED, 'pointer');

    await page.keyboard.down('Space');
    await is(UNPAINTED, 'pan');
    await page.mouse.down();
    await page.mouse.move(on.x, on.y, { steps: 5 });
    await page.mouse.up();
    await is(UNPAINTED, 'pan');
    await page.keyboard.up('Space');
    await is(RED, 'pointer');

    // Nobody is over the canvas any more when it is let go.
    await page.keyboard.down('Space');
    await page.mouse.move(100, on.y, { steps: 5 });
    await page.keyboard.up('Space');
    await is(UNPAINTED, 'pan');
    await undoIsPossible(editor, false);
  });

  test('a click lets go of the strip that the keyboard went to', async ({ editor, page }) => {
    await openStrips(editor, 'festival');
    await editor.canvas.focus();
    await page.keyboard.press('g');
    const picked = await pickedOn(editor);
    const { key, on } = at(
      (await stripsOf(editor)).filter((strip) => strip.key !== picked),
      5,
    );
    await page.mouse.click(on.x, on.y);
    expect(await pickedOn(editor)).toBeNull();
    await expect.poll(() => colorOf(editor, key)).toBe(RED);
    await page.keyboard.press('Backspace');
    await page.mouse.move(1, 1);
    expect(await colorOf(editor, key)).toBe(RED);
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

test.describe('with the keyboard', () => {
  test('goes from strip to strip, paints them and takes the color off', async ({ editor, page }) => {
    await openStrips(editor, 'festival');
    await editor.canvas.focus();
    const press = async (key: string, says: string) => {
      await page.keyboard.press(key);
      await expect(said(editor), key).toHaveText(says);
    };
    await press('g', 'Strip 1 of 50, Not painted');
    const first = (await pickedOn(editor)) ?? '';
    await expect.poll(() => colorOf(editor, first)).toBe(RED);
    await press('g', 'Strip 2 of 50, Not painted');
    const second = (await pickedOn(editor)) ?? '';
    expect(second).not.toBe(first);
    await expect.poll(() => colorOf(editor, first)).toBe(UNPAINTED);
    await press('Shift+G', 'Strip 1 of 50, Not painted');
    await press('Shift+G', 'Strip 50 of 50, Not painted');
    await press('g', 'Strip 1 of 50, Not painted');
    expect(await pickedOn(editor)).toBe(first);

    await undoIsPossible(editor, false);
    await press('Enter', 'Strip 1 is red');
    await undoIsPossible(editor, true);
    expect(await colorOf(editor, first)).toBe(RED);
    // What a key has done can be seen, although Enter would paint it again.
    await press('Backspace', 'Strip 1 is not painted any more');
    await expect.poll(() => colorOf(editor, first)).toBe(UNPAINTED);
    await press('Delete', 'Strip 1 is not painted');
    await press('Control+z', 'Undone');
    await expect.poll(() => colorOf(editor, first)).toBe(RED);
    await press('Control+z', 'Undone');
    await expect.poll(() => colorOf(editor, first)).toBe(UNPAINTED);
    await undoIsPossible(editor, false);

    await press('Enter', 'Strip 1 is red');
    await press('g', 'Strip 2 of 50, Not painted');
    await press('Shift+G', 'Strip 1 of 50, Red');
    await page.keyboard.press('Escape');
    expect(await pickedOn(editor)).toBeNull();
    // The keys do nothing without a strip.
    await page.keyboard.press('Backspace');
    expect(await colorOf(editor, first)).toBe(RED);
  });

  test('the strip has a thick line around it as long as the canvas has the keyboard', async ({
    editor,
    page,
  }) => {
    await openStrips(editor, 'festival_colored');
    await editor.canvas.focus();
    await page.keyboard.press('g');
    const picked = (await pickedOn(editor)) ?? '';
    await expect(editor.canvas.locator('path.stroke-accent')).toHaveCSS('stroke', ACCENT);
    await expect.poll(() => colorOf(editor, picked)).toBe(RED);
    await chooseBrush(editor, 'Yellow');
    expect(await pickedOn(editor)).toBeNull();
    // Enter wouldn't paint it now. The card has the keyboard, so strips of other colors are gray.
    await expect.poll(() => colorOf(editor, picked)).toBe(GRAY);
    await editor.canvas.focus();
    expect(await pickedOn(editor)).toBe(picked);
    await expect.poll(() => colorOf(editor, picked)).toBe(YELLOW);
    await undoIsPossible(editor, false);
  });

  test('that line is as thick beside the outline of the strip at every zoom', async ({ editor, page }) => {
    await openStrips(editor, 'festival_colored');
    await editor.canvas.focus();
    await page.keyboard.press('g');
    /** px on the screen on each side. */
    const beside = () =>
      editor.canvas.locator('path.stroke-accent').evaluate((line) => {
        const copy = line.parentElement?.nextElementSibling?.getAttribute('href') ?? '';
        const strip = document.getElementById(copy.slice(1));
        if (!strip || !(line instanceof SVGPathElement)) throw new Error('No strip is picked');
        const width = (path: Element) => Number.parseFloat(getComputedStyle(path).strokeWidth);
        const { a, b } = line.getScreenCTM() ?? new DOMMatrix();
        return ((width(line) - width(strip)) / 2) * Math.hypot(a, b);
      });
    expect(await beside()).toBeCloseTo(3, 1);
    for (let i = 0; i < 12; i++) await page.keyboard.press('+');
    await expect.poll(() => editor.zoom()).toBe(2000);
    expect(await beside()).toBeCloseTo(3, 1);
  });

  test('works before anything has the keyboard, and after a click on the canvas', async ({
    editor,
    page,
  }) => {
    await openStrips(editor, 'festival');
    await page.keyboard.press('g');
    await expect(editor.canvas).toBeFocused();
    const first = await pickedOn(editor);
    expect(first).not.toBeNull();
    const { x, y } = await editor.canvasBox();
    await page.mouse.click(x + 8, y + 8);
    expect(await pickedOn(editor)).toBeNull();
    await page.keyboard.press('g');
    expect(await pickedOn(editor)).toBe(first);
  });

  test('the view moves to a strip that is outside of it', async ({ editor, page }) => {
    await openStrips(editor, 'festival');
    await editor.canvas.focus();
    for (let i = 0; i < 7; i++) await page.keyboard.press('+');
    const { x: left, y: top, width, height } = await editor.canvasBox();
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('g');
      const corners = await cornersOf(editor, (await pickedOn(editor)) ?? '');
      // At this zoom most strips are larger than the view, and then a part of them has to be in it.
      const isSeen = corners.some(({ x, y }) => x > left && x < left + width && y > top && y < top + height);
      expect(isSeen, `strip ${i + 1}`).toBe(true);
    }
  });

  test('lets go of a strip if undo changes the tiles', async ({ editor, page }) => {
    await editor.open('girih_ii');
    const { middle } = await editor.tile(0);
    await page.mouse.click(middle.x, middle.y);
    await page.keyboard.press('d');
    await switchTo(page, 'Strips');
    await expect(editor.canvas.locator('path[data-strip]')).toHaveCount(132);
    await editor.canvas.focus();
    await page.keyboard.press('g');
    expect(await pickedOn(editor)).not.toBeNull();
    await page.keyboard.press('Control+z');
    await expect(editor.canvas.locator('path[data-strip]')).toHaveCount(66);
    expect(await pickedOn(editor)).toBeNull();
  });

  test('the arrows, the zoom and Tab work as for tiles', async ({ editor, page }) => {
    await openStrips(editor, 'festival');
    await editor.canvas.focus();
    await page.keyboard.press('g');
    const { on, key } = at(await stripsOf(editor), 20);
    await page.keyboard.press('ArrowDown');
    await expect
      .poll(async () => far(at(await stripsOf(editor), 20).on, shifted(on, { y: -80 })))
      .toBeLessThan(1);
    expect(at(await stripsOf(editor), 20).key).toBe(key);
    const zoom = await editor.zoom();
    await page.keyboard.press('+');
    await expect.poll(() => editor.zoom()).toBeGreaterThan(zoom);
    await page.keyboard.press('Tab');
    await expect(editor.canvas).not.toBeFocused();
    expect(await pickedOn(editor)).toBeNull();
  });
});

test('hints say how to paint, until something is painted, and which keys there are', async ({
  editor,
  page,
}) => {
  await openStrips(editor, 'festival');
  const hint = page.getByText('Pick a strip to paint it in the color that is marked in the list.');
  const keys = (text: string) => page.locator('p[aria-hidden]').getByText(text);
  await expect(hint).toBeVisible();
  await expect(page.getByText('50 strips, 50 not painted')).toBeAttached();
  await expect(editor.canvas).toHaveAccessibleDescription(/G goes to the next strip.*Enter paints it/);
  await chooseBrush(editor, 'Not painted');
  await expect(hint).toBeHidden();
  await expect(page.getByText('Pick a color in the list, and then the strips to paint.')).toBeVisible();

  await page.keyboard.press('Tab');
  while (!(await editor.canvas.evaluate((canvas) => canvas === document.activeElement))) {
    await page.keyboard.press('Tab');
  }
  await expect(keys('G goes to a strip. The arrow keys move the view.')).toBeVisible();
  await page.keyboard.press('g');
  await expect(keys('Enter paints this strip, Backspace takes its color off')).toBeVisible();
  await expect(page.getByText('Pick a color in the list, and then the strips to paint.')).toBeHidden();
});

test('the line with the keys doesn’t cover the strip that it is about', async ({ editor, page }) => {
  await openStrips(editor, 'festival');
  await editor.canvas.focus();
  const keys = page.locator('p[aria-hidden]').getByText('Enter paints this strip');
  // Small enough that all of each strip fits into the view.
  await page.keyboard.press('-');
  for (let i = 0; i < 10; i++) {
    for (let up = 0; up < 3; up++) await page.keyboard.press('ArrowUp');
    await page.keyboard.press('g');
    const corners = await cornersOf(editor, (await pickedOn(editor)) ?? '');
    const lowest = Math.max(...corners.map(({ y }) => y));
    expect(lowest, `strip ${i + 1}`).toBeLessThan((await keys.boundingBox())?.y ?? 0);
  }
});

test('once a strip is painted, the hint is gone', async ({ editor, page }) => {
  await openStrips(editor, 'festival');
  const hint = page.getByText('Pick a strip to paint it in the color that is marked in the list.');
  // It lies over the canvas, but not in the way.
  const { x, y, width, height } = (await hint.boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
  const isCanvas = ([left, top]: readonly number[]) =>
    document.elementFromPoint(left ?? 0, top ?? 0)?.closest('[data-canvas]') !== null;
  expect(await page.evaluate(isCanvas, [x + width / 2, y + height / 2])).toBe(true);
  const { on } = at(await stripsOf(editor), 20);
  await page.mouse.click(on.x, on.y);
  await expect(hint).toBeHidden();
  await expect(page.getByText('50 strips, 49 not painted')).toBeAttached();
  await page.keyboard.press('Control+z');
  await expect(hint).toBeVisible();
});

test.describe('strips that can’t be put together', () => {
  const ringAt = async (editor: EditorPage, number: number): Promise<Place> => {
    const box = await conflictsOn(editor).nth(number).boundingBox();
    if (!box) throw new Error(`There is no ring ${number}`);
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };

  test('have a ring where they cross, and the canvas says so', async ({ editor, page }) => {
    await editor.openText(conflictText(), 'conflict');
    const { middle } = await editor.tile(0);
    await page.mouse.click(middle.x, middle.y);
    await page.keyboard.press('d');
    await switchTo(page, 'Strips');
    await expect(conflictsOn(editor)).toHaveCount(2);
    await expect(page.getByText('At 2 places, two strips can’t be interlaced correctly')).toBeVisible();
    await expect(page.getByText(/2 places where two strips can’t be interlaced correctly/)).toBeAttached();

    // Each click brings the next one to the middle of what the bars leave, and after the last one it starts over.
    const canvas = await editor.canvasBox();
    const bars = await page.locator('[data-canvas-bars]').boundingBox();
    const free = { x: canvas.middle.x, y: (canvas.y + (bars?.y ?? 0)) / 2 };
    const show = editor.button('Show the next place');
    const inTheMiddle = (number: number) =>
      expect.poll(async () => far(await ringAt(editor, number), free)).toBeLessThan(2);
    await show.click();
    await inTheMiddle(0);
    await expect(said(editor)).toHaveText('Place 1 of 2');
    await show.click();
    await inTheMiddle(1);
    await show.click();
    await inTheMiddle(0);
  });

  test('can be seen on a small screen too', async ({ editor, page }) => {
    await editor.openText(conflictText(), 'conflict');
    await switchTo(page, 'Strips');
    for (const [width, height] of [
      [667, 375],
      [320, 480],
      [360, 640],
    ] as const) {
      await page.setViewportSize({ width, height });
      await editor.button('Show the place').click();
      const ring = await ringAt(editor, 0);
      const isFree = ({ x, y }: Place) =>
        Array.from({ length: 16 }, (_, i) => (i * Math.PI) / 8).every((angle) =>
          document
            .elementFromPoint(x + 10 * Math.cos(angle), y + 10 * Math.sin(angle))
            ?.matches('[data-canvas]'),
        );
      expect(await page.evaluate(isFree, ring), `${width} x ${height}`).toBe(true);
    }
  });

  test('keep their ring in sight on red strips and when zooming', async ({ editor, page }) => {
    await editor.openText(conflictText(), 'conflict');
    await switchTo(page, 'Strips');
    await expect(conflictsOn(editor)).toHaveCount(1);
    await expect(page.getByText('At 1 place, two strips can’t be interlaced correctly')).toBeVisible();
    const size = async () => (await conflictsOn(editor).boundingBox())?.width ?? 0;
    const before = await size();
    expect(before).toBeGreaterThan(20);
    for (const { key, on } of await stripsOf(editor)) {
      await page.mouse.click(on.x, on.y);
      await expect.poll(() => colorOf(editor, key)).toBe(RED);
    }
    await page.mouse.move(1, 1);
    const { x, y } = await ringAt(editor, 0);
    // In whichever direction the strips go, there is white between them and the ring.
    for (let i = 0; i < 8; i++) {
      const [right, down] = [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)];
      expect(await colorAt(editor, { x: x + 9 * right, y: y + 9 * down })).toBe('rgb(217, 45, 32)');
      const outside = await colorAt(editor, { x: x + 11.5 * right, y: y + 11.5 * down });
      // Nearly, because the edges of a line are blurred.
      const [red = 0, green = 0, blue = 0] = (outside.match(/\d+/g) ?? []).map(Number);
      expect(Math.min(red, green, blue), outside).toBeGreaterThan(240);
    }
    for (let i = 0; i < 4; i++) await editor.button('Zoom out').click();
    await expect.poll(size).toBeCloseTo(before, 0);
  });

  test('aren’t in designs that work', async ({ editor, page }) => {
    await openStrips(editor, 'festival');
    await expect(page.getByText('50 strips, 50 not painted')).toBeAttached();
    await expect(conflictsOn(editor)).toHaveCount(0);
    await expect(page.getByText('can’t be interlaced correctly')).toHaveCount(0);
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
  await expect(page.getByText('The motifs on this pattern can’t be traced into strips.')).toBeVisible();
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
  // The editor goes on loading parts that it doesn't need yet.
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test.describe('in a high contrast mode', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Only Chromium can pretend to be in that mode');
  test.use({ forcedColors: 'active' });

  test('strips and rings keep their colors', async ({ editor, page }) => {
    await openStrips(editor, 'festival_colored');
    const { on } = await stripOf(editor, YELLOW);
    expect(await colorAt(editor, on)).toBe(YELLOW);
    await editor.openText(conflictText(), 'conflict');
    await switchTo(page, 'Strips');
    await expect(conflictsOn(editor).locator('circle').last()).toHaveCSS('stroke', 'rgb(217, 45, 32)');
  });
});

test('colors fade in, but not if the system asks for less motion', async ({ editor, page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Firefox can’t be told what the system asks for');
  await openStrips(editor, 'festival');
  const strip = editor.canvas.locator('path[data-strip]').first();
  await expect(strip).toHaveCSS('transition', 'fill 0.1s cubic-bezier(0.4, 0, 0.2, 1)');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(strip).toHaveCSS('transition-property', 'none');
});
