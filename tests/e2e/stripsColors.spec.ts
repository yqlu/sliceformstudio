import { writeFile } from 'node:fs/promises';
import { largeStrata } from '../support/largeDesign.ts';
import { corpusText } from '../support/recordings.ts';
import { savedText } from '../support/savedFile.ts';
import { ColorList } from './support/colorList.ts';
import type { Place } from './support/editorPage.ts';
import { openStrips, RED, stripsOf, switchTo, UNPAINTED } from './support/strips.ts';
import { expect, test } from './support/test.ts';
import { at } from './support/tileParts.ts';

const YELLOW = 'rgb(255, 235, 59)';
const GREEN = 'rgb(76, 175, 80)';
const TEAL = 'rgb(0, 150, 136)';

/** Red, purple, yellow and orange, and nothing without a color. */
const PAINTED = 'festival_colored';

test.describe('the list', () => {
  test('has a card for each color, and the brush right before “Not painted”', async ({ editor }) => {
    const list = new ColorList(editor);
    await openStrips(editor, PAINTED);
    expect(await list.counts()).toEqual([
      'Red, 8 strips',
      'Purple, 10 strips',
      'Yellow, 16 strips',
      'Orange, 16 strips',
      'Not painted, no strips',
    ]);
    await expect(list.brush('Red')).toHaveAttribute('aria-pressed', 'true');
    await list.brush('Yellow').click();
    await expect(list.brush('Yellow')).toHaveAttribute('aria-pressed', 'true');
    await expect(list.brush('Red')).toHaveAttribute('aria-pressed', 'false');
    await list.pickBrush('Green');
    expect((await list.counts()).slice(-2)).toEqual(['Green, no strips yet', 'Not painted, no strips']);
    await expect(list.brush('Green')).toHaveAttribute('aria-pressed', 'true');
    // There is nothing to list or to cut yet.
    await expect(list.card('Green').getByRole('button')).toHaveCount(2);
  });

  test('is the brush, and “Not painted” takes colors off', async ({ editor }) => {
    const list = new ColorList(editor);
    await openStrips(editor, PAINTED);
    const strip = 12;
    await list.brush('Yellow').click();
    await list.paint(strip);
    await expect.poll(() => list.colorOf(strip)).toBe(YELLOW);
    await list.brush('Not painted').click();
    await list.paint(strip);
    await expect.poll(() => list.colorOf(strip)).toBe(UNPAINTED);
    expect((await list.counts()).at(-1)).toBe('Not painted, 1 strip');
    await editor.button('Undo').click();
    await expect.poll(() => list.colorOf(strip)).toBe(YELLOW);
  });

  test('says that no strip has the color of the brush, and forgets it if the brush is another one', async ({
    editor,
  }) => {
    const list = new ColorList(editor);
    await openStrips(editor, 'festival');
    expect(await list.counts()).toEqual(['Red, no strips yet', 'Not painted, 50 strips']);
    await expect(list.takeOffAll).toHaveCount(0);
    await list.paint(3);
    await expect.poll(() => list.counts()).toEqual(['Red, 1 strip', 'Not painted, 49 strips']);
    await editor.button('Undo').click();
    await list.brush('Not painted').click();
    await expect.poll(() => list.counts()).toEqual(['Not painted, 50 strips']);
  });

  test('of another design has nothing of the one before', async ({ editor, page }, info) => {
    const list = new ColorList(editor);
    const other = info.outputPath('other.slfm');
    await writeFile(other, corpusText('gallery/constellation_i_colored'));
    const choosing = page.waitForEvent('filechooser');
    await openStrips(editor, PAINTED);
    await list.pickBrush('Green');
    expect(await list.counts()).toContain('Green, no strips yet');
    await editor.button('Open').click();
    await editor.button('Choose a file').click();
    await (await choosing).setFiles(other);
    await expect(page.getByRole('dialog')).toBeHidden();
    await switchTo(page, 'Strips');
    await expect
      .poll(() => list.counts())
      .toEqual(['Indigo, 10 strips', 'Teal, 10 strips', 'Blue Grey, 10 strips', 'Not painted, no strips']);
    await expect(list.brush('Indigo')).toHaveAttribute('aria-pressed', 'true');
  });

  test('all colors can be taken off at once, and undo brings them back', async ({ editor, page }) => {
    const list = new ColorList(editor);
    await openStrips(editor, PAINTED);
    const before = await list.counts();
    await list.takeOffAll.click();
    await expect.poll(() => list.counts()).toEqual(['Red, no strips yet', 'Not painted, 50 strips']);
    await expect(list.takeOffAll).toHaveCount(0);
    // The button is gone, but the keyboard isn't lost.
    await expect(list.brush('Red')).toBeFocused();
    await page.keyboard.press('Control+z');
    await expect.poll(() => list.counts()).toEqual(before);
  });
});

test.describe('pointing', () => {
  test('at a card shows its strips on the canvas, until the mouse is gone', async ({ editor }) => {
    const list = new ColorList(editor);
    await openStrips(editor, PAINTED);
    const before = await stripsOf(editor);
    await list.brush('Red').hover();
    await expect.poll(async () => (await list.pointedOut()).length).toBe(8);
    const colors = (await stripsOf(editor)).map(({ color }) => color);
    expect(colors.filter((color) => color === RED)).toHaveLength(8);
    await expect
      .poll(async () => (await stripsOf(editor)).filter(({ color }) => color === UNPAINTED).length)
      .toBe(42);
    await list.moveAway();
    await expect.poll(() => list.pointedOut()).toEqual([]);
    await expect.poll(() => stripsOf(editor)).toEqual(before);
  });

  test('at a row shows only that strip, and nothing is left if the row goes away', async ({
    editor,
    page,
  }) => {
    const list = new ColorList(editor);
    await openStrips(editor, PAINTED);
    await list.caret('Red').click();
    await list.row(30).hover();
    await expect.poll(() => list.pointedOut()).toEqual([30]);
    await list.cross(30).hover();
    await expect.poll(() => list.pointedOut()).toEqual([30]);
    await list.cross(30).click();
    await expect.poll(() => list.pointedOut()).toEqual([]);
    // The one that is under the mouse now.
    await page.mouse.move(100, (await list.row(29).boundingBox())?.y ?? 0);
    await page.mouse.move(100, ((await list.row(29).boundingBox())?.y ?? 0) + 9);
    await expect.poll(() => list.pointedOut()).toEqual([29]);
    // With the keyboard, while the mouse stays there.
    for (const mode of ['Tiles', 'Strips']) await editor.button(mode).press('Enter');
    await expect(list.region).toBeVisible();
    await expect.poll(() => list.pointedOut()).toEqual([]);
  });

  test('also works with the keyboard, but a click leaves nothing behind', async ({ editor, page }) => {
    const list = new ColorList(editor);
    await openStrips(editor, PAINTED);
    await list.brush('Yellow').click();
    await list.moveAway();
    await expect.poll(() => list.pointedOut()).toEqual([]);
    await page.keyboard.press('Tab');
    await expect.poll(async () => (await list.pointedOut()).length).toBe(16);
    await editor.canvas.focus();
    await expect.poll(() => list.pointedOut()).toEqual([]);
  });

  test('begins with the next key if a picker or a dialog has brought the keyboard back', async ({
    editor,
    page,
  }) => {
    const list = new ColorList(editor);
    await openStrips(editor, PAINTED);
    await list.pencil('Red').click();
    await list.swatch('Teal').click();
    await list.moveAway();
    await page.keyboard.press('Escape');
    await expect(list.pencil('Teal')).toBeFocused();
    await expect.poll(() => list.pointedOut()).toEqual([]);
    // Colors fade in.
    await expect
      .poll(async () => (await stripsOf(editor)).map(({ color }) => color))
      .not.toContain(UNPAINTED);
    await page.keyboard.press('Tab');
    await expect(list.scissors('Teal')).toBeFocused();
    await expect.poll(async () => (await list.pointedOut()).length).toBe(8);

    await page.keyboard.press('Enter');
    // It is seen a moment before it has the keyboard. Until then, Escape brings nothing back.
    await expect(page.locator('[role="dialog"]:focus-within')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(list.scissors('Teal')).toBeFocused();
    await expect.poll(() => list.pointedOut()).toEqual([]);
    await page.keyboard.press('Shift+Tab');
    await expect.poll(async () => (await list.pointedOut()).length).toBe(8);
  });

  test('stays at the strip that the keyboard moves or takes a color off', async ({ editor, page }) => {
    const list = new ColorList(editor);
    await openStrips(editor, PAINTED);
    await list.caret('Red').focus();
    await page.keyboard.press('Enter');
    for (let i = 0; i < 3; i++) await page.keyboard.press('Tab');
    await expect(list.row(30)).toBeFocused();
    await page.keyboard.press('Space');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Space');
    await expect.poll(async () => (await list.listed())[0]?.slice(0, 3)).toEqual(['Red', 29, 30]);
    await expect(list.row(30)).toBeFocused();
    await expect.poll(() => list.pointedOut()).toEqual([30]);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(list.cross(31)).toBeFocused();
    await expect.poll(() => list.pointedOut()).toEqual([31]);
  });

  test('follows the keyboard while the mouse lies on the list, and the mouse once it moves', async ({
    editor,
    page,
  }) => {
    const list = new ColorList(editor);
    await openStrips(editor, PAINTED);
    const pointedAt = async (count: number) =>
      expect.poll(async () => (await list.pointedOut()).length).toBe(count);
    await list.brush('Red').click();
    await pointedAt(8);
    for (let i = 0; i < 4; i++) await page.keyboard.press('Tab');
    await expect(list.brush('Purple')).toBeFocused();
    await pointedAt(10);
    const box = await list.brush('Red').boundingBox();
    await page.mouse.move((box?.x ?? 0) + 20, (box?.y ?? 0) + 20);
    await pointedAt(8);
  });

  test('at a strip on the canvas marks the card of its color', async ({ editor, page }) => {
    const list = new ColorList(editor);
    await openStrips(editor, PAINTED);
    const marked = list.region.locator('li', { has: page.locator('.bg-accent') });
    await expect(marked).toHaveCount(0);
    const orange = (await stripsOf(editor)).find(({ color }) => color === 'rgb(255, 152, 0)');
    await page.mouse.move(orange?.on.x ?? 0, orange?.on.y ?? 0);
    await expect(marked).toHaveCount(1);
    await expect(marked.getByRole('button', { name: /^Orange/ })).toBeVisible();
    await list.moveAway();
    await expect(marked).toHaveCount(0);
  });

  test('at a strip on the canvas marks its row if that is there, whichever color the brush has', async ({
    editor,
    page,
  }) => {
    const list = new ColorList(editor);
    await openStrips(editor, PAINTED);
    await list.caret('Red').click();
    await list.caret('Orange').click();
    /** The part of the list that a mark belongs to: a row, or a color if its rows aren't there. */
    const marked = list.region.locator('li .bg-accent').locator('xpath=ancestor::li[1]');
    const strips = await list.canvas();
    for (const [strip, name, cursor] of [
      [24, 'Strip 24 ', 'pointer'],
      // It has the color of the brush. So a click would do nothing, but it still tells which strip this is.
      [30, 'Strip 30 ', 'pan'],
      [2, 'Yellow', 'pointer'],
    ] as const) {
      const { x, y } = strips.get(strip)?.on ?? { x: 0, y: 0 };
      await page.mouse.move(x, y);
      await expect(marked).toHaveCount(1);
      await expect(marked).toHaveText(new RegExp(`^${name}`));
      await expect(editor.canvas).toHaveAttribute('data-cursor', cursor);
    }
    await list.moveAway();
    await expect(marked).toHaveCount(0);
  });
});

test.describe('the strips of a color', () => {
  test('are listed in the order in which they are cut, with their length, and can be found', async ({
    editor,
    page,
  }) => {
    const list = new ColorList(editor);
    await openStrips(editor, PAINTED);
    await list.caret('Red').click();
    expect((await list.listed())[0]).toEqual(['Red', 30, 29, 31, 28, 7, 8, 5, 16]);
    await expect(list.row(30)).toHaveText('Strip 30 319 mm');
    await list.brush('Yellow').click();
    await list.caret('Yellow').click();
    // Both stay open.
    expect((await list.listed()).map((color) => color.length - 1)).toEqual([8, 0, 16, 0, 0]);
    await switchTo(page, 'Tiles');
    await switchTo(page, 'Strips');
    await expect(list.caret('Red')).toHaveAttribute('aria-expanded', 'false');
  });

  test('can be hundreds, and the color stays in view above them', async ({ editor }) => {
    await editor.openText(savedText(largeStrata()), 'large');
    await switchTo(editor.page, 'Strips');
    const list = new ColorList(editor);
    await list.caret('Not painted').click();
    await expect(list.region.locator('[data-row]')).toHaveCount(492);
    await list.row(492).focus();
    await expect(list.row(492)).toBeInViewport();
    await expect(list.brush('Not painted')).toBeInViewport();
    await editor.page.keyboard.press('Space');
    await expect(list.landing).toHaveCount(1);
    await editor.page.keyboard.press('ArrowUp');
    await expect(list.brush('Red')).toBeInViewport();
    await editor.page.keyboard.press('Space');
    await expect.poll(() => list.counts()).toEqual(['Red, 1 strip', 'Not painted, 491 strips']);
  });

  test('a click on a row brings its strip into view', async ({ editor }) => {
    const list = new ColorList(editor);
    await openStrips(editor, PAINTED);
    await list.caret('Red').click();
    const { x, y, width, height } = await editor.canvasBox();
    await editor.drag({ x: x + width - 20, y: y + 20 }, { x: x + 20, y: y + height - 20 });
    const isInView = async () => {
      const { on } = at([...(await list.canvas()).values()], 29);
      return x < on.x && on.x < x + width && y < on.y && on.y < y + height;
    };
    expect(await isInView()).toBe(false);
    await list.row(30).click();
    await expect.poll(isInView).toBe(true);
    await list.moveAway();
    await expect(editor.button('Undo')).toBeDisabled();
  });

  test('lose their color one by one, and the keyboard goes on to the next', async ({ editor, page }) => {
    const list = new ColorList(editor);
    await openStrips(editor, 'festival');
    await list.paint(3, 7, 9);
    await list.caret('Red').click();
    await list.cross(7).focus();
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await list.listed())[0]).toEqual(['Red', 3, 9]);
    await expect(list.cross(9)).toBeFocused();
    await expect(page.getByText('Strip 7 has no color now.')).toBeAttached();
    await page.keyboard.press('Enter');
    await expect(list.cross(3)).toBeFocused();
    await list.brush('Not painted').click();
    await list.cross(3).focus();
    await page.keyboard.press('Enter');
    // The color went away with its last strip.
    await expect.poll(() => list.counts()).toEqual(['Not painted, 50 strips']);
    await expect(list.brush('Not painted')).toBeFocused();
  });
});

test.describe('dragging a row', () => {
  test('changes the order, and shows before what letting go does', async ({ editor, page }) => {
    const list = new ColorList(editor);
    await openStrips(editor, PAINTED);
    await list.caret('Red').click();
    await list.lift(30);
    await expect(list.lifted).toContainText('Strip 30');
    await expect.poll(() => list.pointedOut()).toEqual([30]);
    await list.over(list.row(31));
    await expect.poll(async () => (await list.listed())[0]).toEqual(['Red', 29, 31, 0, 28, 7, 8, 5, 16]);
    const room = await list.landing.boundingBox();
    await expect.poll(() => list.pointedOut()).toEqual([30]);
    // All others have faded.
    await expect.poll(() => list.colorOf(31)).toBe(UNPAINTED);
    const held = await stripsOf(editor);
    await page.mouse.up();
    await expect(list.landing).toHaveCount(0);
    expect((await list.listed())[0]).toEqual(['Red', 29, 31, 30, 28, 7, 8, 5, 16]);
    // Nothing jumps: the row is where there was room for it, and the canvas shows the same.
    expect((await list.row(30).boundingBox())?.y).toBe(room?.y);
    expect(await list.pointedOut()).toEqual([30]);
    expect(await stripsOf(editor)).toEqual(held);
    await editor.button('Undo').click();
    await expect.poll(async () => (await list.listed())[0]).toEqual(['Red', 30, 29, 31, 28, 7, 8, 5, 16]);
    await expect(editor.button('Undo')).toBeDisabled();
  });

  test('gives the strip another color, which the canvas shows already', async ({ editor, page }) => {
    const list = new ColorList(editor);
    await openStrips(editor, PAINTED);
    await list.caret('Red').click();
    await list.caret('Yellow').click();
    const before = at(await list.listed(), 2);
    await list.lift(30);
    await list.over(list.row(Number(before[3])));
    await expect.poll(() => list.colorOf(30)).toBe(YELLOW);
    const held = at(await list.listed(), 2);
    expect(held.filter((strip) => strip !== 0)).toEqual(before);
    expect(held.indexOf(0)).toBeGreaterThan(1);
    await page.mouse.up();
    await expect
      .poll(async () => (await list.listed())[2])
      .toEqual(held.map((strip) => (strip === 0 ? 30 : strip)));
    expect(await list.colorOf(30)).toBe(YELLOW);
    expect(await list.pointedOut()).toEqual([30]);
    await editor.button('Undo').click();
    await expect.poll(() => list.listed()).toContainEqual(before);
    await expect(editor.button('Undo')).toBeDisabled();
  });

  test('also works onto a closed color, onto one without strips, and off all colors', async ({
    editor,
    page,
  }) => {
    const list = new ColorList(editor);
    await openStrips(editor, PAINTED);
    await list.pickBrush('Green');
    await list.caret('Red').click();
    for (const [strip, color, shows] of [
      [30, 'Yellow', YELLOW],
      [29, 'Green', GREEN],
      [31, 'Not painted', UNPAINTED],
    ] as const) {
      await list.lift(strip);
      await list.over(list.brush(color));
      await expect(list.card(color).locator('[data-landing]')).toHaveCount(1);
      await expect.poll(() => list.colorOf(strip)).toBe(shows);
      await page.mouse.up();
      await expect(list.landing).toHaveCount(0);
      expect(await list.pointedOut()).toEqual([strip]);
      expect(await list.colorOf(strip)).toBe(shows);
    }
    expect(await list.counts()).toEqual([
      'Red, 5 strips',
      'Purple, 10 strips',
      'Yellow, 17 strips',
      'Orange, 16 strips',
      'Green, 1 strip',
      'Not painted, 1 strip',
    ]);
    await list.caret('Yellow').click();
    expect((await list.listed())[2]?.at(-1)).toBe(30);
  });

  test('goes by where the mouse is let go, also if it was on its way a moment before', async ({
    editor,
    page,
  }) => {
    const list = new ColorList(editor);
    await openStrips(editor, PAINTED);
    await list.caret('Red').click();
    /** Moves the mouse there and lets go, before the page can draw anything in between. */
    const flickTo = async (place: Place) => {
      await page.evaluate(({ x, y }) => {
        for (const type of ['pointermove', 'pointerup']) {
          const event = { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerType: 'mouse' };
          // The mouse has the number 1 in Chromium and 0 in Firefox.
          for (const pointerId of [0, 1])
            document.body.dispatchEvent(new PointerEvent(type, { ...event, pointerId }));
        }
      }, place);
      await page.mouse.up();
      await expect(list.landing).toHaveCount(0);
    };
    const yellow = await list.brush('Yellow').boundingBox();
    if (!yellow) throw new Error('There is no Yellow');
    const onYellow = { x: yellow.x + yellow.width / 2, y: yellow.y + yellow.height / 2 };

    // It was over its own color until then.
    await list.lift(30);
    await flickTo(onYellow);
    await expect.poll(() => list.colorOf(30)).toBe(YELLOW);
    expect((await list.counts())[2]).toBe('Yellow, 17 strips');
    await editor.button('Undo').click();
    await expect.poll(() => list.colorOf(30)).toBe(RED);

    // It was over yellow until then, and beside the list it goes back.
    await list.lift(30);
    await list.over(list.brush('Yellow'));
    await expect.poll(() => list.colorOf(30)).toBe(YELLOW);
    await flickTo({ x: 1420, y: 880 });
    await expect.poll(() => list.colorOf(30)).toBe(RED);
    await expect(editor.button('Undo')).toBeDisabled();
  });

  test('scrolls a long list also from above the name of its color', async ({ editor, page }) => {
    await page.setViewportSize({ width: 1366, height: 650 });
    const list = new ColorList(editor);
    await openStrips(editor, 'strata_colored');
    await list.caret('Red').click();
    const scrolled = () => list.region.evaluate(({ scrollTop }) => scrollTop);
    const box = await list.region.boundingBox();
    if (!box) throw new Error('There is no list');
    const [x, top] = [box.x + 100, box.y + 30];
    // From the canvas and from the top bar, so that it never was above a row there.
    for (const from of [
      { x: box.x + box.width + 200, y: top },
      { x, y: box.y - 20 },
    ]) {
      await list.isReadyToDrag();
      await page.mouse.move(x, box.y + 250);
      await page.mouse.down();
      await page.mouse.move(x, box.y + 260, { steps: 4 });
      await expect(list.landing).toHaveCount(1);
      await page.mouse.move(from.x, from.y, { steps: 4 });
      await list.region.evaluate((region) => region.scrollTo(0, 900));
      await page.mouse.move(x, top, { steps: 10 });
      await expect.poll(scrolled).toBeLessThan(600);
      await page.keyboard.press('Escape');
      await page.mouse.up();
      await expect(list.landing).toHaveCount(0);
    }
    // Its name is a button again.
    await list.brush('Red').click();
    await expect(list.brush('Red')).toHaveAttribute('aria-pressed', 'true');
  });

  test('Escape puts everything back, and so does letting go beside the list', async ({ editor, page }) => {
    const list = new ColorList(editor);
    await openStrips(editor, PAINTED);
    await list.caret('Red').click();
    const before = await list.listed();
    await list.lift(30);
    await list.over(list.brush('Yellow'));
    await expect.poll(() => list.colorOf(30)).toBe(YELLOW);
    await page.keyboard.press('Escape');
    await expect(list.landing).toHaveCount(0);
    await page.mouse.up();
    expect(await list.listed()).toEqual(before);

    await list.lift(30);
    await list.over(list.brush('Yellow'));
    await list.moveAway();
    await expect.poll(() => list.colorOf(30)).toBe(RED);
    await page.mouse.up();
    await expect(list.landing).toHaveCount(0);
    await expect.poll(() => list.pointedOut()).toEqual([]);
    expect(await list.listed()).toEqual(before);
    await expect(editor.button('Undo')).toBeDisabled();
  });

  test('works with the keyboard, which says where the strip is', async ({ editor, page }) => {
    const list = new ColorList(editor);
    await openStrips(editor, PAINTED);
    await list.caret('Red').click();
    const says = (text: string) => expect(page.getByText(text, { exact: true })).toBeAttached();
    await list.row(30).focus();
    await page.keyboard.press('Space');
    await expect(list.landing).toHaveCount(1);
    // Otherwise screen readers would keep the arrow keys for themselves.
    await expect(list.row(30)).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await says('Red, place 3 of 8');
    await page.keyboard.press('Space');
    await expect.poll(async () => (await list.listed())[0]).toEqual(['Red', 29, 31, 30, 28, 7, 8, 5, 16]);
    await says('Strip 30 is in Red, place 3 of 8 now.');
    await expect(list.row(30)).toBeFocused();

    await page.keyboard.press('Space');
    await expect(list.landing).toHaveCount(1);
    for (let i = 0; i < 7; i++) await page.keyboard.press('ArrowDown');
    await says('Yellow');
    await expect.poll(() => list.colorOf(30)).toBe(YELLOW);
    await page.keyboard.press('Escape');
    await says('Strip 30 is where it was.');
    await expect(list.row(30)).toBeFocused();
    await expect.poll(() => list.colorOf(30)).toBe(RED);

    await page.keyboard.press('Space');
    await expect(list.landing).toHaveCount(1);
    for (let i = 0; i < 7; i++) await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await says('Strip 30 is in Yellow now.');
    await expect(list.brush('Yellow')).toBeFocused();
    expect((await list.counts()).slice(0, 3)).toEqual([
      'Red, 7 strips',
      'Purple, 10 strips',
      'Yellow, 17 strips',
    ]);
  });

  test('with the keyboard ends as soon as someone goes on elsewhere', async ({ editor, page }) => {
    const list = new ColorList(editor);
    await openStrips(editor, PAINTED);
    await list.caret('Red').click();
    const before = await list.listed();
    const width = list.region.getByRole('textbox', { name: 'Strip width' });
    const { x, y } = await editor.canvasBox();
    const hold = async () => {
      await list.row(30).focus();
      await page.keyboard.press('Space');
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('ArrowDown');
      await expect.poll(async () => at(await list.listed(), 0).slice(0, 4)).toEqual(['Red', 29, 31, 0]);
    };
    for (const goOn of [
      () => width.click(),
      () => page.mouse.click(x + 20, y + 20),
      () => list.brush('Yellow').click(),
      // As a screen reader does it.
      () => width.focus(),
    ]) {
      await hold();
      await goOn();
      await expect(list.landing).toHaveCount(0);
      expect(await list.listed()).toEqual(before);
      await expect(list.row(30)).not.toBeFocused();
    }
    await expect(list.brush('Yellow')).toHaveAttribute('aria-pressed', 'true');
    await expect(width).toBeFocused();
    await page.keyboard.press('Control+a');
    await page.keyboard.type('8');
    await page.keyboard.press('Enter');
    await expect(width).toHaveValue('8');
    expect(await list.listed()).toEqual(before);
    await editor.button('Undo').click();
    await expect(editor.button('Undo')).toBeDisabled();
  });

  test('takes a space bar that is held for one press', async ({ editor, page }) => {
    const list = new ColorList(editor);
    await openStrips(editor, PAINTED);
    await list.caret('Red').click();
    const holdSpace = async () => {
      for (let i = 0; i < 4; i++) await page.keyboard.down('Space');
      await page.keyboard.up('Space');
    };
    await list.row(30).focus();
    await holdSpace();
    await expect(list.landing).toHaveCount(1);
    await page.keyboard.press('ArrowDown');
    await holdSpace();
    await expect(list.landing).toHaveCount(0);
    expect((await list.listed())[0]).toEqual(['Red', 29, 30, 31, 28, 7, 8, 5, 16]);
  });
});

test.describe('the color of a card', () => {
  test('is shown on its strips while the mouse is on a swatch, and a click keeps it', async ({
    editor,
    page,
  }) => {
    const list = new ColorList(editor);
    await openStrips(editor, PAINTED);
    const [before, counts] = [await stripsOf(editor), await list.counts()];
    const red = before.flatMap(({ color }, i) => (color === RED ? [i + 1] : []));
    await list.pencil('Red').click();
    await expect(list.swatch('Red')).toHaveAttribute('aria-checked', 'true');
    await list.swatch('Teal').hover();
    await expect.poll(() => list.pointedOut()).toEqual(red);
    await expect.poll(() => list.colorOf(at(red, 0))).toBe(TEAL);
    await expect(list.field).toHaveValue('Teal');
    await list.field.hover();
    await expect(list.field).toHaveValue('Red');
    await expect.poll(() => list.pointedOut()).toEqual([]);
    await expect.poll(() => stripsOf(editor)).toEqual(before);

    await list.swatch('Teal').click();
    await expect.poll(async () => (await list.counts())[0]).toBe('Teal, 8 strips');
    // It was the brush, and it still is.
    await expect(list.brush('Teal')).toHaveAttribute('aria-pressed', 'true');
    // Nothing looks different after the click.
    expect(await list.pointedOut()).toEqual(red);
    await expect(list.swatch('Teal')).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('Escape');
    await expect(list.picker).toHaveCount(0);
    await expect(list.pencil('Teal')).toBeFocused();
    await editor.button('Undo').click();
    // The brush too, or there would be a card for a color that nobody wants.
    await expect.poll(() => list.counts()).toEqual(counts);
    await expect(list.brush('Red')).toHaveAttribute('aria-pressed', 'true');
    await expect(editor.button('Undo')).toBeDisabled();
    await editor.button('Redo').click();
    await expect(list.brush('Teal')).toHaveAttribute('aria-pressed', 'true');
  });

  test('can be one that other strips have, and the next choice is still about the same strips', async ({
    editor,
    page,
  }) => {
    const list = new ColorList(editor);
    await openStrips(editor, PAINTED);
    await list.pencil('Red').click();
    await list.swatch('Yellow').click();
    await expect
      .poll(() => list.counts())
      .toEqual(['Yellow, 24 strips', 'Purple, 10 strips', 'Orange, 16 strips', 'Not painted, no strips']);
    await expect(page.getByText(/^Red is part of Yellow now/)).toBeAttached();
    await list.swatch('Green').click();
    await expect
      .poll(() => list.counts())
      .toEqual([
        'Green, 8 strips',
        'Purple, 10 strips',
        'Yellow, 16 strips',
        'Orange, 16 strips',
        'Not painted, no strips',
      ]);
  });

  // In the legacy app, the strips were red after this.
  test('can go back to an earlier one without closing the picker', async ({ editor }) => {
    const list = new ColorList(editor);
    await openStrips(editor, PAINTED);
    await list.pencil('Orange').click();
    for (const color of ['Green', 'Indigo', 'Green']) await list.swatch(color).click();
    await expect.poll(async () => (await list.counts())[3]).toBe('Green, 16 strips');
    await list.swatch('Orange').click();
    await expect.poll(async () => (await list.counts())[3]).toBe('Orange, 16 strips');
  });

  test('can be dragged to in the square, which is one undo step', async ({ editor, page }) => {
    const list = new ColorList(editor);
    await openStrips(editor, PAINTED);
    await list.pencil('Red').click();
    const box = await list.picker.getByRole('slider', { name: 'Color' }).boundingBox();
    if (!box) throw new Error('There is no square');
    await page.mouse.move(box.x + 60, box.y + 30);
    await page.mouse.down();
    await page.mouse.move(box.x + 100, box.y + 60, { steps: 5 });
    await expect.poll(async () => (await list.pointedOut()).length).toBe(8);
    const tried = await list.field.inputValue();
    // Longer than keys that follow each other may take.
    await page.waitForTimeout(1100);
    await page.mouse.move(box.x + 120, box.y + 70, { steps: 5 });
    await expect(list.field).not.toHaveValue(tried);
    await expect.poll(async () => (await list.counts())[0]).toBe('Red, 8 strips');
    await page.mouse.up();
    const chosen = await list.field.inputValue();
    await expect.poll(async () => (await list.counts())[0]).toBe(`${chosen}, 8 strips`);
    await expect(list.swatch(chosen)).toHaveAttribute('aria-checked', 'true');
    await editor.button('Undo').click();
    await expect.poll(async () => (await list.counts())[0]).toBe('Red, 8 strips');
    await expect(editor.button('Undo')).toBeDisabled();
  });

  test('is shown among the others once a drag in the square has ended beside it', async ({
    editor,
    page,
  }) => {
    const list = new ColorList(editor);
    await openStrips(editor, PAINTED);
    await list.pencil('Red').click();
    const box = await list.picker.getByRole('slider', { name: 'Color' }).boundingBox();
    if (!box) throw new Error('There is no square');
    const canvas = await editor.canvasBox();
    for (const [x, y] of [
      [box.x + box.width + 30, box.y + 40],
      [canvas.x + canvas.width - 20, canvas.y + 20],
    ] as const) {
      await page.mouse.move(box.x + 60, box.y + 60);
      await page.mouse.down();
      await page.mouse.move(x, y, { steps: 5 });
      await expect.poll(async () => (await list.pointedOut()).length).toBe(8);
      await page.mouse.up();
      await expect.poll(() => list.pointedOut()).toEqual([]);
      await expect(list.picker).toBeVisible();
    }
  });

  test('changes with the arrow keys in the square, and all of them are one choice', async ({
    editor,
    page,
  }) => {
    const list = new ColorList(editor);
    await openStrips(editor, PAINTED);
    const recent = list.picker.getByRole('radiogroup', { name: 'Recent colors' }).getByRole('radio');
    const square = list.picker.getByRole('slider', { name: 'Color' });
    await list.pencil('Red').click();
    await list.field.fill('#123456');
    await list.field.press('Enter');
    await square.focus();
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowLeft');
    // Longer than keys that follow each other may take.
    await page.waitForTimeout(1100);
    await page.keyboard.press('ArrowUp');
    // The other bar is part of it.
    await page.keyboard.press('Tab');
    await page.keyboard.press('ArrowRight');
    const chosen = await list.field.inputValue();
    await expect.poll(async () => (await list.counts())[0]).toBe(`${chosen}, 8 strips`);
    await expect.poll(async () => (await list.pointedOut()).length).toBe(8);
    await expect(recent).toHaveCount(2);
    await expect(recent.first()).toHaveAccessibleName(chosen);
    await expect(recent.last()).toHaveAccessibleName('#123456');
    // Another visit is another choice.
    await list.field.focus();
    await square.focus();
    await page.keyboard.press('ArrowLeft');
    await expect(recent).toHaveCount(3);
    await page.keyboard.press('Escape');
    for (const color of [chosen, '#123456', 'Red']) {
      await editor.button('Undo').click();
      await expect.poll(async () => (await list.counts())[0]).toBe(`${color}, 8 strips`);
    }
    await expect(editor.button('Undo')).toBeDisabled();
  });

  test('follows undo, and the picker closes if its color is gone', async ({ editor, page }) => {
    const list = new ColorList(editor);
    await openStrips(editor, PAINTED);
    await list.brush('Orange').click();
    await list.paint(30);
    await expect.poll(async () => (await list.counts())[3]).toBe('Orange, 17 strips');
    await list.pencil('Orange').click();
    await list.swatch('Teal').click();
    await expect.poll(async () => (await list.counts())[3]).toBe('Teal, 17 strips');
    await expect(list.swatch('Teal')).toBeFocused();
    await page.keyboard.press('Control+z');
    await expect(list.swatch('Orange')).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('Control+z');
    await expect.poll(async () => (await list.counts())[3]).toBe('Orange, 16 strips');
    await expect(list.picker).toHaveCount(0);
  });
});

test.describe('the picker', () => {
  test('goes through the swatches with the arrow keys, and shows each one', async ({ editor, page }) => {
    const list = new ColorList(editor);
    await openStrips(editor, PAINTED);
    await list.pencil('Red').focus();
    await page.keyboard.press('Enter');
    await expect(list.swatch('Red')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(list.swatch('Pink')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(list.swatch('Pink 300')).toBeFocused();
    await expect
      .poll(async () => (await stripsOf(editor)).filter(({ color }) => color === 'rgb(240, 98, 146)').length)
      .toBe(8);
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    // There is nothing further on this side.
    await expect(list.swatch('Red 300')).toBeFocused();
    await expect(list.swatch('Red')).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('Space');
    await expect.poll(async () => (await list.counts())[0]).toBe('Red 300, 8 strips');
    await expect(list.swatch('Red 300')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(list.pencil('Red 300')).toBeFocused();

    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowRight');
    await expect(page.getByText('Pink 300', { exact: true })).toBeVisible();
    // The tooltip doesn't need an Escape of its own.
    await page.keyboard.press('Escape');
    await expect(list.picker).toHaveCount(0);
    expect((await list.counts())[0]).toBe('Red 300, 8 strips');
  });

  test('reads codes and names, and says what is wrong with others', async ({ editor, page }) => {
    const list = new ColorList(editor);
    await openStrips(editor, 'festival');
    await list.otherColor.click();
    const brush = async () => (await list.counts())[0]?.replace(', no strips yet', '');
    for (const [typed, name] of [
      ['#12AB9F', '#12AB9F'],
      ['12ab9e', '#12AB9E'],
      ['rgb(18, 171, 157)', '#12AB9D'],
      ['rebeccapurple', '#663399'],
      ['light blue 300', 'Light Blue 300'],
      ['teal', 'Teal'],
    ] as const) {
      await list.field.fill(typed);
      // It counts at once, so nobody paints with another color than the one that they typed.
      await expect.poll(brush).toBe(name);
    }
    await page.keyboard.press('Enter');
    const mistake = list.picker.getByText('Type a code like #12AB9F or a name like teal.');
    for (const typed of ['tealish', 'inherit', '#12ab9', 'rgb(1 2 3 / 0.5)']) {
      await list.field.fill(typed);
      await expect(mistake).toHaveCount(0);
      await page.keyboard.press('Enter');
      await expect(mistake).toBeVisible();
      await expect.poll(brush).toBe('Teal');
    }
    // Nobody has chosen what this was on the way.
    await list.field.fill('#12a');
    await expect.poll(brush).toBe('#1122AA');
    await list.field.press('Backspace');
    await list.field.press('Backspace');
    await expect.poll(brush).toBe('Teal');
    await list.field.fill('pink');
    await page.keyboard.press('Enter');
    await expect(mistake).toHaveCount(0);
    await expect(list.field).toHaveValue('Pink');
  });

  test('gives a typed color to strips once someone goes on, and not on the way there', async ({
    editor,
    page,
  }) => {
    const list = new ColorList(editor);
    await openStrips(editor, PAINTED);
    await list.pencil('Yellow').click();
    // Halfway, this is the color of other strips.
    await list.field.fill('red');
    await expect.poll(async () => (await list.pointedOut()).length).toBe(16);
    await list.field.press('End');
    await page.keyboard.type(' 100');
    await page.keyboard.press('Enter');
    await expect
      .poll(async () => (await list.counts()).slice(0, 3))
      .toEqual(['Red, 8 strips', 'Purple, 10 strips', 'Red 100, 16 strips']);
    await list.field.fill('blue');
    await page.keyboard.press('Escape');
    await expect(list.picker).toHaveCount(0);
    expect((await list.counts())[2]).toBe('Red 100, 16 strips');
    const colors = async () => (await stripsOf(editor)).map(({ color }) => color);
    await expect.poll(colors).toContain('rgb(255, 205, 210)');
    expect(await colors()).not.toContain('rgb(33, 150, 243)');
  });

  /** Without Enter. */
  const typeFor = async (list: ColorList, card: string, color: string) => {
    await list.pencil(card).click();
    await list.field.fill(color);
    await expect.poll(async () => (await list.pointedOut()).length).toBe(16);
  };

  test('what was typed counts when someone goes on elsewhere', async ({ editor, page }) => {
    const list = new ColorList(editor);
    await openStrips(editor, PAINTED);
    const { x, y, width } = await editor.canvasBox();
    for (const [goOn, brush] of [
      // There is nothing further in the picker, so this leaves it.
      [() => page.keyboard.press('Tab'), 'Red'],
      [() => page.mouse.click(x + width - 20, y + 20), 'Red'],
      [() => list.brush('Orange').click(), 'Orange'],
      // The click is for a button that isn't there any more.
      [() => list.pencil('Yellow').click(), 'Red'],
    ] as const) {
      await typeFor(list, 'Yellow', '#123456');
      await goOn();
      await expect(list.picker).toHaveCount(0);
      await expect.poll(async () => (await list.counts())[2]).toBe('#123456, 16 strips');
      await expect(list.brush(brush)).toHaveAttribute('aria-pressed', 'true');
      await editor.button('Undo').click();
      await expect.poll(async () => (await list.counts())[2]).toBe('Yellow, 16 strips');
      await expect(editor.button('Undo')).toBeDisabled();
      await list.brush('Red').click();
    }
    await typeFor(list, 'Yellow', '#123456');
    const strips = await stripsOf(editor);
    const beside = strips.findIndex(({ on, color }) => on.x > 900 && color !== RED) + 1;
    await list.paint(beside);
    await expect(list.picker).toHaveCount(0);
    await expect.poll(() => list.colorOf(beside)).toBe(RED);
    expect((await list.counts())[2]).toMatch(/^#123456, /);
  });

  test('a click does the same if what was typed moves its card away', async ({ editor }) => {
    const list = new ColorList(editor);
    await openStrips(editor, PAINTED);
    const after = ['Red, 24 strips', 'Purple, 10 strips', 'Orange, 16 strips', 'Not painted, no strips'];
    await typeFor(list, 'Yellow', 'red');
    await list.brush('Orange').click();
    await expect.poll(() => list.counts()).toEqual(after);
    await expect(list.brush('Orange')).toHaveAttribute('aria-pressed', 'true');
    await editor.button('Undo').click();
    await typeFor(list, 'Yellow', 'red');
    await list.pencil('Orange').click();
    await expect(list.swatch('Orange')).toHaveAttribute('aria-checked', 'true');
    expect(await list.counts()).toEqual(after);
  });

  test('remembers the last other colors for the next time', async ({ editor, page }) => {
    const list = new ColorList(editor);
    await openStrips(editor, PAINTED);
    for (const color of ['#123456', 'Green', '#654321']) await list.pickBrush(color);
    await list.pencil('Orange').click();
    const recent = list.picker.getByRole('radiogroup', { name: 'Recent colors' }).getByRole('radio');
    await expect(recent).toHaveCount(2);
    await expect(recent.first()).toHaveAccessibleName('#654321');
    await recent.last().click();
    await expect.poll(async () => (await list.counts())[3]).toBe('#123456, 16 strips');
    await expect(recent.first()).toHaveAccessibleName('#123456');
    await page.keyboard.press('Escape');
    await list.otherColor.click();
    await list.field.fill('#abcdef');
    await list.brush('Red').click();
    await list.otherColor.click();
    await expect(recent.first()).toHaveAccessibleName('#ABCDEF');
    await page.reload();
    await list.otherColor.click();
    await expect(recent).toHaveCount(0);
  });

  test('stays open for other choices, and a click on a strip closes it and paints', async ({ editor }) => {
    const list = new ColorList(editor);
    await openStrips(editor, 'festival');
    await list.otherColor.click();
    const place = await list.picker.boundingBox();
    for (const color of ['Green', 'Red', 'Green']) await list.swatch(color).click();
    // The list grew above its button.
    expect(await list.picker.boundingBox()).toEqual(place);
    const strips = await stripsOf(editor);
    const beside = strips.findIndex(({ on }) => on.x > (place ? place.x + place.width + 20 : 0));
    await list.paint(beside + 1);
    await expect(list.picker).toHaveCount(0);
    await expect.poll(() => list.colorOf(beside + 1)).toBe(GREEN);
    await expect(editor.canvas).toBeFocused();
    expect(await list.counts()).toEqual(['Green, 1 strip', 'Not painted, 49 strips']);
  });

  test('its button closes it again, and that of another card takes it over', async ({ editor }) => {
    const list = new ColorList(editor);
    await openStrips(editor, PAINTED);
    await list.pencil('Red').click();
    await expect(list.pencil('Red')).toHaveAttribute('aria-expanded', 'true');
    await list.pencil('Red').click();
    await expect(list.picker).toHaveCount(0);
    await list.pencil('Red').click();
    // The card is made anew, and so is its button.
    await list.swatch('Teal').click();
    await list.pencil('Teal').click();
    await expect(list.picker).toHaveCount(0);
    await list.pencil('Teal').click();
    await list.pencil('Orange').click();
    await expect(list.swatch('Orange')).toHaveAttribute('aria-checked', 'true');
    await expect(list.pencil('Teal')).toHaveAttribute('aria-expanded', 'false');
  });
});
