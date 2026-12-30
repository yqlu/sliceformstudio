import type { Page } from '@playwright/test';
import { ColorList } from './support/colorList.ts';
import type { EditorPage, Place } from './support/editorPage.ts';
import {
  changeIn,
  gateForLight,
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
/** The part of the picture that is shade on the table: darker than that, and with far less color than all paper of the design. */
const shadeIn = (picture: Picture): number => {
  // Near a corner of the canvas there is only the table.
  const table = lightness(picture, 20, 20);
  return shareOf(
    picture,
    (color) => Math.max(...color) - Math.min(...color) < 60 && Math.max(...color) < table - 15,
  );
};
const lightness = ({ at }: Picture, x: number, y: number) =>
  at(x, y).reduce((sum, part) => sum + part, 0) / 3;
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
    // It flies once all of it is ready, and nothing gets ready while the clock stands still.
    await expect(async () => {
      const before = await paperNow(editor);
      await page.waitForTimeout(200);
      expect(before.isLit && before.drawn > 0).toBe(true);
      expect((await paperNow(editor)).drawn).toBe(before.drawn);
    }).toPass({ timeout: 15_000 });
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
    await switchTo(page, '3D');
    await waitForPaper(editor);
    const above = await paperPicture(editor);
    const first = spotIn(above, RED);
    expect(Math.hypot(first.x - flat.x, first.y - flat.y)).toBeLessThan(5);
    await page.clock.runFor(1000);
    const fitted = await paperPicture(editor);
    expectMoved(fitted, above);

    await switchTo(page, 'Strips');
    await expect(paperOn(editor)).toBeHidden();
    await switchTo(page, '3D');
    await waitForPaper(editor);
    expectSame(await paperPicture(editor), fitted);
  });

  test('straight from Tiles, it waits for light and shade, and has them from the start of its flight', async ({
    editor,
    page,
  }) => {
    const letLight = await gateForLight(page);
    await page.clock.install();
    await editor.open('festival_colored');
    await letLight(false);
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
    await switchTo(page, '3D');
    // Until the paper is there, and all that it waits for is its light
    await expect(async () => {
      await page.clock.runFor(16);
      const { isLit, drawn } = await paperNow(editor);
      expect(isLit && drawn > 0).toBe(true);
    }).toPass({ intervals: [10], timeout: 15_000 });
    await page.clock.runFor(1000);
    await expect(page.getByRole('status')).toHaveText('Loading 3D');
    await expect(paperOn(editor)).toBeHidden();

    await letLight(true);
    await expect(async () => {
      await page.clock.runFor(16);
      expect(await paperOn(editor).isVisible()).toBe(true);
    }).toPass({ intervals: [10], timeout: 15_000 });
    await expect(page.getByRole('status')).toBeHidden();
    const above = await paperPicture(editor);
    // It is 0.04 if the shade only begins to fade in here.
    expect(shadeIn(above)).toBeGreaterThan(0.08);
    await page.clock.runFor(1000);
    expectMoved(await paperPicture(editor), above);
  });

  test('after an edit, the paper is there without its light, which comes in no time once it is ready', async ({
    editor,
    page,
  }) => {
    const letLight = await gateForLight(page);
    await page.clock.install();
    await openPaper(editor, 'festival_colored');
    await paperPicture(editor);
    await switchTo(page, 'Tiles');
    await editor.pencil(0).click();
    await page.getByRole('slider').first().focus();
    await page.keyboard.press('ArrowRight');
    await editor.button('Apply').click();
    await letLight(false);
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
    await switchTo(page, '3D');
    await waitForPaper(editor);
    await expect(page.getByRole('status')).toBeHidden();
    const before = await paperPicture(editor);
    // It has only flown the first time.
    await page.clock.runFor(1000);
    expectSame(await paperPicture(editor), before);

    await letLight(true);
    // As on a phone, where a frame with shade takes this long. If the shade had to wait for the light to fade in, or was drawn more
    // than once, it would take twice as many.
    for (let frame = 0; frame < 15; frame++) await page.clock.fastForward(100);
    const soon = await paperPicture(editor);
    await page.clock.runFor(3000);
    const last = await paperPicture(editor);
    expectSame(soon, last);
    expect(shadeIn(last)).toBeGreaterThan(shadeIn(before) + 0.02);
  });

  test('where shade makes frames late, a lift takes no longer, and most of the shade waits for it', async ({
    editor,
    page,
  }) => {
    const letLight = await gateForLight(page);
    await page.clock.install();
    await openPaper(editor, 'festival_colored');
    await paperPicture(editor);
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
    const draw = async (frames: number, ms: number) => {
      for (let i = 0; i < frames; i++) await page.clock.fastForward(ms);
    };
    const red = new ColorList(editor).brush('Red');
    // The app only knows it once it has drawn some.
    for (let i = 0; i < 2; i++) {
      await red.click();
      await draw(40, 100);
    }
    await paperPicture(editor);

    await letLight(false);
    const { drawn } = await paperNow(editor);
    await red.click();
    await draw(8, 50);
    // It would be 42 in each frame with all of it.
    expect((await paperNow(editor)).drawn - drawn).toBeLessThan(8 * 10);
    const soon = spotIn(await paperPicture(editor), RED);
    await draw(8, 50);
    const last = spotIn(await paperPicture(editor), RED);
    expect(Math.hypot(last.x - soon.x, last.y - soon.y)).toBeLessThan(0.3);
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

  test('a line at the bottom says how to lift strips until it is closed, and a screen reader hears of the keys', async ({
    editor,
  }) => {
    await openPaper(editor, 'festival_colored');
    const hint = editor.page.getByText('Select a color or strip in the list to lift it up.');
    await expect(hint).toBeVisible();
    await editor.button('Close hint').click();
    await expect(hint).toBeHidden();
    await openPaper(editor, 'festival_colored');
    await expect(hint).toBeHidden();
    await expect(editor.canvas).toHaveAccessibleDescription(/The arrow keys rotate the model/);
    // Those are only there for the flat strips.
    await expect(editor.canvas).not.toHaveAccessibleDescription(/Enter paints|G goes/);
  });
});

test.describe('light and shade', () => {
  test('the paper has its shade on the table, and all of it follows the appearance', async ({
    editor,
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await openPaper(editor, 'festival_colored');
    const light = await paperPicture(editor);
    expect(lightness(light, 20, 20)).toBeGreaterThan(200);
    expect(shadeIn(light)).toBeGreaterThan(0.02);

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
    // Above the list, and not on the canvas.
    await expect(colorsOf(editor).getByText('Select a color or strip to lift it up.')).toBeVisible();
    await expect(editor.page.getByText('Select a color or strip in the list to lift it up.')).toBeHidden();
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
    // While it is only prepared, nobody has to know.
    await page.waitForTimeout(1500);
    await expect(page.getByText('can’t show 3D')).toHaveCount(0);
    await switchTo(page, '3D');
    await expect(editor.notice).toContainText(
      'This browser can’t show 3D right now. Check that hardware acceleration is on.',
    );
    await isIn(editor, 'Strips');
    await expect(paperOn(editor)).toHaveCount(0);
    expect(page.workers()).toEqual([]);
    editor.complaints.length = 0;
  });

  test('because the browser had none for a while, the next click tries again', async ({ editor, page }) => {
    await page.addInitScript(() => {
      const own = HTMLCanvasElement.prototype.getContext;
      Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
        value(this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
          const isGone = kind.startsWith('webgl') && !Reflect.get(window, 'isBack');
          return isGone ? null : Reflect.apply(own, this, [kind, ...rest]);
        },
      });
    });
    const bringBack = () => page.evaluate(() => Object.assign(window, { isBack: true }).isBack);
    await openStrips(editor, 'festival_colored');
    await switchTo(page, '3D');
    await expect(editor.notice).toContainText('can’t show 3D');
    await bringBack();
    await switchTo(page, '3D');
    await waitForPaper(editor);
    await isIn(editor, '3D');
    editor.complaints.length = 0;
  });

  test('because its worker breaks, it says so, and the next click tries again', async ({ editor, page }) => {
    await page.addInitScript(() => {
      const Own = window.Worker;
      window.Worker = class extends Own {
        constructor(...all: ConstructorParameters<typeof Worker>) {
          const broken = URL.createObjectURL(new Blob(['throw new Error("broken")']));
          super(Reflect.get(window, 'isBack') ? all[0] : broken, all[1]);
        }
      };
    });
    await openPaper(editor, 'festival_colored').catch(() => {});
    await expect(editor.notice).toContainText('can’t show 3D');
    await isIn(editor, 'Strips');
    await page.evaluate(() => Object.assign(window, { isBack: true }).isBack);
    await switchTo(page, '3D');
    await waitForPaper(editor);
    expect(spotIn(await paperPicture(editor), RED).share).toBeGreaterThan(0.005);
    editor.complaints.length = 0;
  });

  test('because the graphics card is taken away for good, it says so', async ({ editor, page }) => {
    await openPaper(editor, 'festival_colored');
    await paperOn(editor).evaluate((canvas) => {
      if (!(canvas instanceof HTMLCanvasElement)) throw new Error('No canvas');
      canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
    });
    await expect(editor.notice).toContainText('can’t show 3D', { timeout: 10_000 });
    await isIn(editor, 'Strips');
    await switchTo(page, '3D');
    await waitForPaper(editor);
    expect(spotIn(await paperPicture(editor), RED).share).toBeGreaterThan(0.005);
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

test('whoever stays in Tiles loads nothing for 3D, and it is there soon after someone goes to Strips', async ({
  editor,
  page,
}) => {
  const loaded: string[] = [];
  page.on('request', (request) => loaded.push(request.url()));
  const forPaper = () => loaded.filter((url) => /PaperCanvas|three/i.test(url));
  const allElse = arrivalOf(page, 'StripsColumn', 'AdjustColumn', 'CropColumn', 'LoadedMenu', 'MotifPanel');
  await editor.open('festival_colored');
  await allElse();
  expect(forPaper()).toEqual([]);
  await switchTo(page, 'Strips');
  await expect.poll(() => forPaper().length).toBeGreaterThan(0);
});

test.describe('what is worked out beside the page', () => {
  /** What has come from the worker, in order. */
  async function watchWork(page: Page) {
    await page.addInitScript(() => {
      const work: string[] = [];
      Object.assign(window, { work });
      const Own = window.Worker;
      window.Worker = class extends Own {
        constructor(...all: ConstructorParameters<typeof Worker>) {
          super(...all);
          this.addEventListener('message', ({ data }) => data.kind && work.push(data.kind));
        }
      };
    });
    return () =>
      page.evaluate(() => {
        const work: unknown = Reflect.get(window, 'work');
        return Array.isArray(work) ? work.splice(0).map(String) : [];
      });
  }

  test('is ready when someone comes from Strips, and is never done twice', async ({ editor, page }) => {
    const newWork = await watchWork(page);
    await openStrips(editor, 'festival_colored');
    const all: string[] = [];
    await expect.poll(async () => all.push(...(await newWork())) && all).toEqual(['paper', 'light']);
    for (const mode of ['3D', 'Strips', '3D', 'Tiles', '3D'] as const) {
      await switchTo(page, mode);
      if (mode === '3D') await paperPicture(editor);
    }
    expect(await newWork()).toEqual([]);
  });

  for (const [card, isDrawn] of [
    ['a graphics card', true],
    ['the processor', false],
  ] as const) {
    test(`is ${isDrawn ? '' : 'not '}drawn ahead of time by ${card}`, async ({ editor, page }) => {
      await page.addInitScript(
        (name) => {
          const own = WebGL2RenderingContext.prototype.getParameter;
          // The names of the renderer, as every browser has them and as Chromium and Safari have them.
          const NAMES = [0x1f01, 0x9246];
          WebGL2RenderingContext.prototype.getParameter = function (asked) {
            return NAMES.includes(asked) ? name : own.call(this, asked);
          };
        },
        isDrawn ? 'Some card' : 'ANGLE (Google, Vulkan (SwiftShader Device))',
      );
      const newWork = await watchWork(page);
      await openStrips(editor, 'festival_colored');
      const all: string[] = [];
      await expect.poll(async () => all.push(...(await newWork())) && all).toEqual(['paper', 'light']);
      if (isDrawn) await expect.poll(async () => (await paperNow(editor)).drawn).toBeGreaterThan(0);
      else {
        await page.waitForTimeout(600);
        expect((await paperNow(editor)).drawn).toBe(0);
      }
      await switchTo(page, '3D');
      await waitForPaper(editor);
      expect(spotIn(await paperPicture(editor), RED).share).toBeGreaterThan(0.005);
    });
  }

  test('is only the light for another color, and only that of lifted strips once', async ({
    editor,
    page,
  }) => {
    const newWork = await watchWork(page);
    const list = new ColorList(editor);
    await openPaper(editor, 'festival_colored');
    await paperPicture(editor);
    expect(await newWork()).toEqual(['paper', 'light']);
    await list.takeOffAll.click();
    await paperPicture(editor);
    expect(await newWork()).toEqual(['light']);
    await editor.button('Undo').click();
    await paperPicture(editor);
    await newWork();

    const lift = async () => {
      await list.brush('Red').click();
      await paperPicture(editor);
    };
    await lift();
    expect(await newWork()).toEqual(['aloft']);
    await lift();
    await lift();
    expect(await newWork()).toEqual([]);
  });

  test('starts anew when the tiles have changed', async ({ editor, page }) => {
    const newWork = await watchWork(page);
    await openPaper(editor, 'festival_colored');
    await paperPicture(editor);
    await switchTo(page, 'Tiles');
    await newWork();
    await editor.canvas.focus();
    await page.keyboard.press('n');
    await page.keyboard.press('Control+z');
    // Nothing for as long as nobody goes back.
    await page.waitForTimeout(600);
    expect(await newWork()).toEqual([]);
    const { middle } = await editor.tile(0);
    await page.mouse.click(middle.x, middle.y);
    await page.keyboard.press('ArrowRight');
    await switchTo(page, '3D');
    await paperPicture(editor);
    expect(await newWork()).toEqual(['paper', 'light']);
  });
});
