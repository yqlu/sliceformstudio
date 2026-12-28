import { ColorList } from './support/colorList.ts';
import type { EditorPage, Place } from './support/editorPage.ts';
import {
  changeIn,
  middleOf,
  openPaper,
  paperNow,
  paperOn,
  paperPicture,
  spotIn,
  test,
  waitForPaper,
} from './support/paper.ts';
import { difference, type Picture, readPicture, shareOf } from './support/pictures.ts';
import { arrivalOf, leaveOut } from './support/scripts.ts';
import { chooseBrush, colorOf, colorsOf, openStrips, stripsOf, switchTo } from './support/strips.ts';
import { expect } from './support/test.ts';

const isIn = ({ page }: EditorPage, mode: 'Tiles' | 'Strips' | '3D') =>
  expect(
    page.getByRole('group', { name: 'Canvas content' }).getByRole('button', { name: mode, exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
/** Red of the paint in the gallery, as a hue. */
const RED = 4;
/** More than this part of the canvas is other px, when the camera is somewhere else. */
const MOVED = 0.02;
const expectSame = (one: Picture, other: Picture) => expect(changeIn(one, other)).toBeLessThan(0.001);
const expectMoved = (one: Picture, other: Picture) => expect(changeIn(one, other)).toBeGreaterThan(MOVED);

// Large pictures take long to compare.
test.use({ viewport: { width: 1000, height: 700 } });

test('3D is a mode of its own, with the colors beside it, and a link can open it', async ({
  editor,
  page,
}) => {
  await openPaper(editor, 'festival_colored');
  await isIn(editor, '3D');
  await expect(colorsOf(editor).getByRole('button', { name: /^Red/ })).toBeVisible();
  // There is no zoom in percent where things are nearer and further away.
  await expect(editor.zoomButton).toBeHidden();
  await expect(editor.button('Zoom in')).toBeVisible();
  expect(spotIn(await paperPicture(editor), RED).share).toBeGreaterThan(0.005);

  await switchTo(page, 'Strips');
  await isIn(editor, 'Strips');
  await expect(paperOn(editor)).toBeHidden();
  await expect(editor.zoomButton).toBeVisible();
  await switchTo(page, 'Tiles');
  await isIn(editor, 'Tiles');
  await expect(paperOn(editor)).toBeHidden();
});

test('it shows what was painted in Strips and undone since, from where someone left it', async ({
  editor,
  page,
}) => {
  await openPaper(editor, 'festival');
  const middle = await middleOf(editor);
  await editor.drag(middle, { x: middle.x + 90, y: middle.y - 40 });
  const unpainted = await paperPicture(editor);
  expect(spotIn(unpainted, RED).share).toBe(0);

  await switchTo(page, 'Strips');
  await chooseBrush(editor, 'Red');
  const [strip] = await stripsOf(editor);
  if (!strip) throw new Error('There are no strips');
  await page.mouse.click(strip.on.x, strip.on.y);
  await expect.poll(() => colorOf(editor, strip.key)).toBe('rgb(244, 67, 54)');
  await switchTo(page, '3D');
  expect(spotIn(await paperPicture(editor), RED).share).toBeGreaterThan(0.0005);
  await editor.button('Undo').click();
  await isIn(editor, '3D');
  expectSame(await paperPicture(editor), unpainted);
});

test.describe('with motion', () => {
  test.use({ hasMotion: true });

  test('it comes out of the flat view, but only the first time', async ({ editor, page }) => {
    await page.clock.install();
    await openStrips(editor, 'festival_colored');
    await page.mouse.move(1, 1);
    const flat = spotIn(await readPicture(await editor.canvas.screenshot()), RED);
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
    await switchTo(page, '3D');
    await waitForPaper(editor);
    const first = spotIn(await paperPicture(editor), RED);
    expect(Math.hypot(first.x - flat.x, first.y - flat.y)).toBeLessThan(5);
    await page.clock.runFor(1000);
    const fitted = await paperPicture(editor);
    const there = spotIn(fitted, RED);
    expect(Math.hypot(there.x - first.x, there.y - first.y)).toBeGreaterThan(10);

    await switchTo(page, 'Strips');
    await expect(paperOn(editor)).toBeHidden();
    await switchTo(page, '3D');
    await waitForPaper(editor);
    expectSame(await paperPicture(editor), fitted);
  });
});

test('another design begins with all of it in view', async ({ editor, page }) => {
  await openPaper(editor, 'festival_colored');
  const fitted = await paperPicture(editor);
  await editor.button('Zoom in').click();
  await editor.button('Zoom in').click();
  expectMoved(await paperPicture(editor), fitted);
  await page.goto('app.html?template=festival_colored&strips=3d');
  await waitForPaper(editor);
  expectSame(await paperPicture(editor), fitted);
});

test.describe('to look at it from all sides', () => {
  test('dragging turns it, the right button moves it, and the wheel zooms', async ({ editor, page }) => {
    await openStrips(editor, 'festival_colored');
    const zoom = await editor.zoom();
    await switchTo(page, '3D');
    await waitForPaper(editor);
    const middle = await middleOf(editor);
    const fitted = await paperPicture(editor);

    await editor.drag(middle, { x: middle.x + 120, y: middle.y });
    const turned = await paperPicture(editor);
    expectMoved(turned, fitted);
    await editor.drag({ x: middle.x + 120, y: middle.y }, middle);
    expectSame(await paperPicture(editor), fitted);

    await page.mouse.move(middle.x, middle.y);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(middle.x + 100, middle.y + 60, { steps: 5 });
    await page.mouse.up({ button: 'right' });
    const moved = await paperPicture(editor);
    const [from, to] = [spotIn(fitted, RED), spotIn(moved, RED)];
    // What is near moves further than what is far away.
    expect(Math.abs(to.x - from.x - 100)).toBeLessThan(15);
    expect(Math.abs(to.y - from.y - 60)).toBeLessThan(15);

    await page.mouse.wheel(0, -300);
    await expect
      .poll(async () => spotIn(await paperPicture(editor), RED).share)
      .toBeGreaterThan(to.share * 1.3);

    // Nothing of that is a change, and the flat view behind it has stayed where it was.
    await expect(editor.button('Undo')).toBeDisabled();
    await editor.button('Zoom to fit').click();
    expectSame(await paperPicture(editor), fitted);
    await switchTo(page, 'Strips');
    expect(await editor.zoom()).toBe(zoom);
  });

  test('so do the arrow keys, + and −, and 0 goes back', async ({ editor, page }) => {
    await openPaper(editor, 'festival_colored');
    const fitted = await paperPicture(editor);
    await editor.canvas.focus();
    for (const [there, back] of [
      ['ArrowLeft', 'ArrowRight'],
      ['ArrowUp', 'ArrowDown'],
      ['+', '-'],
    ] as const) {
      await page.keyboard.press(there);
      expectMoved(await paperPicture(editor), fitted);
      await page.keyboard.press(back);
      expectSame(await paperPicture(editor), fitted);
    }
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('+');
    await page.keyboard.press('0');
    expectSame(await paperPicture(editor), fitted);
  });

  test('the line at the bottom says how', async ({ editor }) => {
    await openPaper(editor, 'festival_colored');
    await expect(editor.page.getByText('Drag to rotate, right-drag to pan, scroll to zoom.')).toBeVisible();
  });
});

test.describe('light and shade', () => {
  const lightness = ({ at }: Picture, x: number, y: number) =>
    at(x, y).reduce((sum, part) => sum + part, 0) / 3;

  test('the paper has its shade on the table, and all of it follows the appearance', async ({
    editor,
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await openPaper(editor, 'festival_colored');
    const light = await paperPicture(editor);
    // Near a corner of the canvas there is only the table.
    expect(lightness(light, 20, 20)).toBeGreaterThan(200);
    // Darker than the table, and with far less color than all paper of this design.
    const table = lightness(light, 20, 20);
    const isShade = (color: readonly number[]) =>
      Math.max(...color) - Math.min(...color) < 60 && Math.max(...color) < table - 15;
    expect(shareOf(light, isShade)).toBeGreaterThan(0.02);

    await page.emulateMedia({ colorScheme: 'dark' });
    await expect.poll(async () => lightness(await paperPicture(editor), 20, 20)).toBeLessThan(60);
    expect(spotIn(await paperPicture(editor), RED).share).toBeGreaterThan(0.005);
  });

  test('the table is marble, and iron in dark mode, or plain if its pictures can’t be loaded', async ({
    editor,
    page,
  }) => {
    const both = async () => {
      await page.emulateMedia({ colorScheme: 'light' });
      await openPaper(editor, 'festival_colored');
      const light = await paperPicture(editor);
      await page.emulateMedia({ colorScheme: 'dark' });
      await expect.poll(async () => lightness(await paperPicture(editor), 20, 20)).toBeLessThan(60);
      return { light, dark: await paperPicture(editor) };
    };
    const there = await both();
    await page.route('**/*.avif', (route) => route.abort());
    const plain = await both();
    for (const mode of ['light', 'dark'] as const) {
      // Both are calm. So this counts px that differ by a bit, all over the table.
      const isOther = (color: readonly number[], { x, y }: Place) =>
        color.some((part, i) => Math.abs(part - (plain[mode].at(x, y)[i] ?? 0)) > 1);
      expect(shareOf(there[mode], isOther)).toBeGreaterThan(0.2);
      // The paper looks the same on it.
      expect(spotIn(plain[mode], RED).share / spotIn(there[mode], RED).share).toBeCloseTo(1, 1);
    }
    // The browser complains about pictures that don't arrive.
    editor.complaints.length = 0;
  });

  test.describe('in a high contrast mode', () => {
    test.skip(
      ({ browserName }) => browserName !== 'chromium',
      'Only Chromium can pretend to be in that mode',
    );
    test.use({ forcedColors: 'active', colorScheme: 'dark' });

    test('are as they always are, because they are the picture and not the app', async ({ editor, page }) => {
      await openPaper(editor, 'festival_colored');
      const forced = await paperPicture(editor);
      await page.emulateMedia({ forcedColors: 'none' });
      await page.reload();
      await waitForPaper(editor);
      expectSame(await paperPicture(editor), forced);
    });
  });

  test('nothing is drawn while nobody does anything', async ({ editor, page }) => {
    const drawn = async () => (await paperNow(editor)).drawn;
    const expectRest = async () => {
      await paperPicture(editor);
      const before = await drawn();
      await page.waitForTimeout(600);
      expect(await drawn()).toBe(before);
    };
    await openPaper(editor, 'festival_colored');
    await expectRest();
    expect(await drawn()).toBeGreaterThan(0);
    // The heights of lifted paper once never got to where they should be, because of rounding.
    await new ColorList(editor).brush('Red').click();
    await expectRest();
    // Nor in another mode, where the canvas is hidden.
    await switchTo(page, 'Strips');
    await expect(paperOn(editor)).toBeHidden();
    const before = await drawn();
    await page.waitForTimeout(600);
    expect(await drawn()).toBe(before);
  });
});

test.describe('the settings beside it', () => {
  const slider = (editor: EditorPage, name: string) => colorsOf(editor).getByRole('slider', { name });
  const field = (editor: EditorPage, name: string) => colorsOf(editor).getByRole('textbox', { name });

  test('are those that can be seen there', async ({ editor, page }) => {
    await openPaper(editor, 'festival_colored');
    await expect(slider(editor, 'Strip height')).toBeVisible();
    await expect(slider(editor, 'Extension')).toBeVisible();
    await expect(colorsOf(editor).getByRole('slider')).toHaveCount(2);
    await expect(colorsOf(editor).getByRole('checkbox', { name: 'Outlines' })).toBeHidden();
    await switchTo(page, 'Strips');
    await expect(slider(editor, 'Strip width')).toBeVisible();
    await expect(slider(editor, 'Extension')).toBeVisible();
    await expect(slider(editor, 'Strip height')).toBeHidden();
    await expect(colorsOf(editor).getByRole('checkbox', { name: 'Outlines' })).toBeVisible();
  });

  test('the paper follows the one for its height, which is one undo step', async ({ editor, page }) => {
    await openPaper(editor, 'festival_colored');
    const before = await paperPicture(editor);
    const height = await field(editor, 'Strip height').inputValue();
    const track = await slider(editor, 'Strip height').locator('..').boundingBox();
    if (!track) throw new Error('There is no slider');
    const middle = { x: track.x + track.width / 2, y: track.y + track.height / 2 };
    await editor.drag(
      middle,
      { x: middle.x + 50, y: middle.y },
      { meanwhile: async () => expectMoved(await paperPicture(editor), before) },
    );
    const higher = await field(editor, 'Strip height').inputValue();
    expect(Number(higher)).toBeGreaterThan(Number(height));

    // It is the one that the cutting templates have.
    await new ColorList(editor).scissors('Red').click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByRole('textbox', { name: 'Strip height' })).toHaveValue(higher);
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();

    await editor.button('Undo').click();
    await expect(field(editor, 'Strip height')).toHaveValue(height);
    await expect(editor.button('Undo')).toBeDisabled();
    expectSame(await paperPicture(editor), before);
  });

  test('longer ends look the same at once as when the paper is made anew', async ({ editor, page }) => {
    await page.clock.install();
    await openPaper(editor, 'festival_colored');
    const before = await paperPicture(editor);
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
    await slider(editor, 'Extension').focus();
    await page.keyboard.press('End');
    await expect(field(editor, 'Extension')).toHaveValue('80');
    await page.clock.runFor(60);
    const stretched = await paperPicture(editor);
    await page.clock.runFor(500);
    // Then only the light and shade of the ends are new.
    const [atOnce, later] = [
      difference(stretched, before),
      difference(await paperPicture(editor), stretched),
    ];
    expect(atOnce).toBeGreaterThan(0.01);
    expect(later).toBeLessThan(atOnce / 2.5);
  });
});

test.describe('with fingers', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Only Chromium has fingers for tests');
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('one turns it, and two move it and zoom', async ({ editor }) => {
    await openPaper(editor, 'festival_colored');
    const { x, y } = await middleOf(editor);
    const fitted = await paperPicture(editor);
    await editor.touch([{ from: { x, y }, to: { x: x + 80, y } }]);
    expectMoved(await paperPicture(editor), fitted);
    await editor.touch([{ from: { x: x + 80, y }, to: { x, y } }]);
    expectSame(await paperPicture(editor), fitted);

    const { share } = spotIn(fitted, RED);
    await editor.touch([
      { from: { x: x - 40, y }, to: { x: x - 80, y } },
      { from: { x: x + 40, y }, to: { x: x + 80, y } },
    ]);
    expect(spotIn(await paperPicture(editor), RED).share).toBeGreaterThan(share * 1.5);
    await expect(editor.page.getByText('Drag to rotate, use two fingers to pan and zoom.')).toBeVisible();
  });
});

test.describe('if 3D isn’t possible', () => {
  test('because the browser has none, it says so and shows the flat strips', async ({ editor, page }) => {
    await page.addInitScript(() => {
      const own = HTMLCanvasElement.prototype.getContext;
      Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
        value(this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
          return kind.startsWith('webgl') ? null : Reflect.apply(own, this, [kind, ...rest]);
        },
      });
    });
    await openStrips(editor, 'festival_colored');
    await switchTo(page, '3D');
    await expect(editor.notice).toContainText(
      'This browser can’t show 3D right now. Check that hardware acceleration is on.',
    );
    await isIn(editor, 'Strips');
    await expect(paperOn(editor)).toHaveCount(0);
    editor.complaints.length = 0;
  });

  test('because its code doesn’t arrive, it says so, and the next click tries again', async ({
    editor,
    page,
  }) => {
    editor.mayMissFiles = true;
    const bringBack = await leaveOut(page, 'PaperCanvas');
    await openStrips(editor, 'festival_colored');
    await switchTo(page, '3D');
    await expect(editor.notice).toContainText('This part of the editor couldn’t be loaded.');
    await isIn(editor, 'Strips');
    await bringBack();
    await switchTo(page, '3D');
    await waitForPaper(editor);
    await isIn(editor, '3D');
  });
});

test('after the computer has slept, the paper is there again', async ({ editor }) => {
  await openPaper(editor, 'festival_colored');
  const before = await paperPicture(editor);
  await paperOn(editor).evaluate(async (canvas) => {
    if (!(canvas instanceof HTMLCanvasElement)) throw new Error('No canvas');
    const lose = canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context');
    if (!lose) throw new Error('This browser can’t lose it');
    const lost = new Promise((resolve) => canvas.addEventListener('webglcontextlost', resolve));
    lose.loseContext();
    await lost;
    const restored = new Promise((resolve) => canvas.addEventListener('webglcontextrestored', resolve));
    setTimeout(() => lose.restoreContext(), 50);
    await restored;
  });
  expectSame(await paperPicture(editor), before);
  editor.complaints.length = 0;
});

test('whoever stays in Tiles and Strips loads nothing for 3D', async ({ editor, page }) => {
  const loaded: string[] = [];
  page.on('request', (request) => loaded.push(request.url()));
  const isForPaper = (url: string) => /PaperCanvas|three/i.test(url);
  const allElse = arrivalOf(page, 'StripsColumn', 'AdjustColumn', 'CropColumn', 'LoadedMenu', 'MotifPanel');
  await openStrips(editor, 'festival_colored');
  await allElse();
  expect(loaded.filter(isForPaper)).toEqual([]);
  await switchTo(page, '3D');
  await waitForPaper(editor);
  expect(loaded.filter(isForPaper).length).toBeGreaterThan(0);
});
