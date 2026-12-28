import type { Locator } from '@playwright/test';
import sharp from 'sharp';
import { largeStrata } from '../support/largeDesign.ts';
import { savedText } from '../support/savedFile.ts';
import { nameField } from './support/bar.ts';
import type { EditorPage } from './support/editorPage.ts';
import {
  difference,
  drawnPart,
  hasColorNear,
  pictureBy,
  readPicture,
  shareWith,
} from './support/pictures.ts';
import { colorsOf, openStrips, stripsOf, switchTo } from './support/strips.ts';
import { expect, test } from './support/test.ts';

const slider = (editor: EditorPage, name: string) => colorsOf(editor).getByRole('slider', { name });
const field = (editor: EditorPage, name: string) => colorsOf(editor).getByRole('textbox', { name });
/** The outline of the first strip. */
const outline = ({ canvas }: EditorPage) => canvas.locator('path[data-strip]').first().getAttribute('d');
const stroke = ({ canvas }: EditorPage) =>
  canvas
    .locator('path[data-strip]')
    .first()
    .evaluate((path) => getComputedStyle(path).stroke);

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('Not on the screen');
  return box;
}
/** Around all strips, in px in the window. The browser would give the box around a turned group instead. */
const aroundStrips = ({ canvas }: EditorPage) =>
  canvas.evaluate((element) => {
    const corners = [...element.querySelectorAll<SVGPathElement>('path[data-strip]')].flatMap((path) =>
      [...(path.getAttribute('d') ?? '').matchAll(/[ML](\S+?) ([^MLZ]+)/g)].map(([, x, y]) =>
        new DOMPoint(Number(x), Number(y)).matrixTransform(path.getScreenCTM() ?? undefined),
      ),
    );
    const [xs, ys] = [corners.map(({ x }) => x), corners.map(({ y }) => y)];
    const [x, y] = [Math.min(...xs), Math.min(...ys)];
    return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
  });

test.describe('settings of strips', () => {
  test('the canvas follows the slider for the width, which is one undo step', async ({ editor, page }) => {
    await openStrips(editor, 'festival_colored');
    const before = await outline(editor);
    const { x, y, width, height } = await boxOf(slider(editor, 'Strip width').locator('..'));
    const thumb = { x: x + width / 2, y: y + height / 2 };
    await editor.drag(
      thumb,
      { x: thumb.x + 60, y: thumb.y },
      {
        meanwhile: async () => {
          await expect.poll(() => outline(editor)).not.toBe(before);
          const wide = await outline(editor);
          await page.mouse.move(thumb.x + 90, thumb.y);
          await expect.poll(() => outline(editor)).not.toBe(wide);
        },
      },
    );
    expect(Number(await field(editor, 'Strip width').inputValue())).toBeGreaterThan(9);
    await editor.button('Undo').click();
    await expect(field(editor, 'Strip width')).toHaveValue('5');
    await expect.poll(() => outline(editor)).toBe(before);
    await expect(editor.button('Undo')).toBeDisabled();
  });

  test('typed values work, and percent have no rounding errors', async ({ editor }) => {
    await openStrips(editor, 'festival');
    await field(editor, 'Strip width').fill('99');
    await field(editor, 'Strip width').press('Enter');
    await expect(field(editor, 'Strip width')).toHaveValue('30');
    const extension = field(editor, 'Extension');
    // 0.29 * 100 isn't 29 for a computer.
    for (const typed of ['7', '29', '57', '58']) {
      await extension.fill(typed);
      await extension.press('Enter');
      await expect(extension).toHaveValue(typed);
      // What screen readers say.
      await expect(slider(editor, 'Extension')).toHaveAttribute('aria-valuenow', typed);
    }
    // 0.58 of 50 px, 1.2 times as long on paper, at 90 px to an inch.
    await expect(colorsOf(editor)).toContainText('Adds 9.8 mm of paper at each open end');
    await slider(editor, 'Extension').press('ArrowRight');
    await expect(extension).toHaveValue('59');
    await slider(editor, 'Extension').press('End');
    await expect(extension).toHaveValue('80');
  });

  test('undo right after some steps takes back all of them', async ({ editor }) => {
    await openStrips(editor, 'festival');
    const thumb = slider(editor, 'Strip width');
    await thumb.focus();
    // All before the next frame, as it happens if the browser is busy with a large design.
    await thumb.evaluate(async (input) => {
      const press = async (init: KeyboardEventInit) => {
        input.dispatchEvent(new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true }));
        // The page finishes its work after each one, as with real keys.
        await Promise.resolve();
      };
      for (let i = 0; i < 3; i++) await press({ key: 'ArrowRight' });
      await press({ key: 'z', code: 'KeyZ', ctrlKey: true });
    });
    await expect(editor.button('Undo')).toBeDisabled();
    await expect(editor.button('Redo')).toBeEnabled();
    await expect(thumb).toHaveValue('5');
    await thumb.press('ArrowRight');
    await expect(thumb).toHaveValue('5.1');
  });

  test('without an extension, strips end at their last slits, and it says what that means', async ({
    editor,
  }) => {
    await openStrips(editor, 'festival');
    const { width } = await aroundStrips(editor);
    await field(editor, 'Extension').fill('0');
    await expect(colorsOf(editor)).toContainText('fine for an image, not for cutting');
    await expect.poll(async () => (await aroundStrips(editor)).width).toBeLessThan(width - 5);
  });

  test('outlines can be turned off', async ({ editor }) => {
    await openStrips(editor, 'festival');
    expect(await stroke(editor)).toBe('rgb(0, 0, 0)');
    await colorsOf(editor).getByText('Outlines').click();
    await expect.poll(() => stroke(editor)).toBe('none');
    await expect(colorsOf(editor).getByRole('checkbox', { name: 'Outlines' })).not.toBeChecked();
    await editor.button('Undo').click();
    await expect.poll(() => stroke(editor)).toBe('rgb(0, 0, 0)');
  });

  test('a design that takes long to draw skips steps instead of falling behind', async ({ editor, page }) => {
    const body = savedText(largeStrata());
    await page.route('**/slfm_files/gallery/large.slfm', (route) => route.fulfill({ body }));
    await openStrips(editor, 'large');
    const before = Number(await field(editor, 'Strip width').inputValue());
    const after = (before + 3).toFixed(1);
    // As if a key was held down, and the browser was busy while it repeated.
    const drawings = await slider(editor, 'Strip width').evaluate(async (input, goal) => {
      const path = document.querySelector('path[data-strip]');
      if (!path || !(input instanceof HTMLInputElement)) throw new Error('Not in strip view');
      let count = 0;
      new MutationObserver(() => count++).observe(path, { attributeFilter: ['d'] });
      const { port1, port2 } = new MessageChannel();
      const press = { key: 'ArrowRight', bubbles: true, cancelable: true };
      port1.onmessage = () => input.dispatchEvent(new KeyboardEvent('keydown', press));
      for (let i = 0; i < 30; i++) port2.postMessage(null);
      while (input.value !== goal) await new Promise((resolve) => requestAnimationFrame(resolve));
      return count;
    }, after);
    expect(drawings).toBeLessThan(15);
    await expect(field(editor, 'Strip width')).toHaveValue(after);
  });
});

/** Something small in the design is then as large as the canvas, and not in its middle. */
async function zoomIn(editor: EditorPage): Promise<void> {
  const before = await editor.zoom();
  const { x, y, width, height } = await editor.canvasBox();
  await editor.page.mouse.move(x + width / 3, y + height / 4);
  await editor.page.mouse.wheel(0, -400);
  await expect.poll(() => editor.zoom()).toBeGreaterThan(before);
  // The drawing is in its final place as soon as the view stays the same.
  await expect(async () => {
    const zoom = await editor.zoom();
    await editor.page.waitForTimeout(200);
    expect(await editor.zoom()).toBe(zoom);
  }).toPass();
}

const dialogOf = ({ page }: EditorPage) => page.getByRole('dialog', { name: 'Export image' });
async function openDialog(editor: EditorPage): Promise<Locator> {
  await editor.button('Export image').click();
  return dialogOf(editor);
}
const saveIn = (dialog: Locator) => dialog.getByRole('button', { name: 'Export', exact: true });

async function save(editor: EditorPage, format: string, part = 'The whole design') {
  const dialog = await openDialog(editor);
  await dialog.getByRole('radio', { name: part }).click();
  await dialog.getByRole('radio', { name: new RegExp(`^${format}`) }).click();
  return pictureBy(editor.page, () => saveIn(dialog).click());
}

test.describe('pictures of strips', () => {
  test('a PNG has the whole design in its colors, whatever part is in view', async ({ editor }) => {
    await openStrips(editor, 'festival_colored');
    const strips = await stripsOf(editor);
    const onScreen = await aroundStrips(editor);
    await zoomIn(editor);
    const { name, bytes } = await save(editor, 'Medium PNG, 1600 × 1600 px');
    expect(name).toBe('festival_colored.png');
    await expect(dialogOf(editor)).toBeHidden();
    await expect(editor.notice).toContainText('Downloaded as “festival_colored.png”.');

    const picture = await readPicture(bytes);
    expect([picture.width, picture.height]).toEqual([1600, 1600]);
    const drawn = drawnPart(picture);
    // Some white all around, but not more than it takes.
    for (const free of [drawn.left, drawn.top, 1600 - drawn.right, 1600 - drawn.bottom]) {
      expect(free).toBeGreaterThan(30);
      expect(free).toBeLessThan(80);
    }
    const inPicture = (place: { readonly x: number; readonly y: number }) => ({
      x: drawn.left + ((place.x - onScreen.x) / onScreen.width) * drawn.width,
      y: drawn.top + ((place.y - onScreen.y) / onScreen.height) * drawn.height,
    });
    expect(strips).toHaveLength(50);
    for (const { key, on, color } of strips) {
      // The place can be at the edge of the strip, which is 12 px wide here.
      expect(hasColorNear(picture, inPicture(on), color, 4), `strip ${key} is ${color}`).toBe(true);
    }
  });

  test('an SVG shows the same as a PNG', async ({ editor }) => {
    // With a longer side of 1600 px, its height is 1465.5 px. Nothing may shine through at the edge because of that.
    await openStrips(editor, 'foliage_colored');
    const png = await readPicture((await save(editor, 'Medium PNG')).bytes);
    const svg = await save(editor, 'SVG');
    expect(svg.name).toBe('foliage_colored.svg');
    const { width: natural = 0 } = await sharp(svg.bytes).metadata();
    const { width, height } = png;
    expect(width).toBe(1600);
    // It has 72 px to an inch if nobody says anything else.
    const drawn = await sharp(svg.bytes, { density: (72 * width) / natural })
      .resize(width, height, { fit: 'fill' })
      .flatten({ background: '#ffffff' })
      .png()
      .toBuffer();
    expect(difference(png, await readPicture(drawn))).toBeLessThan(0.005);
  });

  test('what is in view is downloaded as the canvas shows it', async ({ editor, page }) => {
    // Then the canvas is as wide as the smallest picture, so that both have the same px.
    await page.setViewportSize({ width: 1000, height: 700 });
    await openStrips(editor, 'festival_colored');
    await zoomIn(editor);
    const { width, height } = await editor.canvasBox();
    expect(width).toBe(800);
    await page.mouse.move(1, 1);
    // Without what lies on the canvas.
    const screen = await editor.canvas.screenshot({
      style: '[data-canvas] ~ * { visibility: hidden !important; }',
    });
    const { bytes } = await save(editor, 'Small PNG', 'What is in view');
    const picture = await readPicture(bytes);
    expect([picture.width, picture.height]).toEqual([800, height]);
    expect(difference(picture, await readPicture(screen))).toBeLessThan(0.005);
  });

  test('looks like the canvas without outlines and colors too', async ({ editor }) => {
    await openStrips(editor, 'festival');
    await colorsOf(editor).getByText('Outlines').click();
    const picture = await readPicture((await save(editor, 'Medium PNG')).bytes);
    expect(shareWith(picture, [0, 0, 0])).toBe(0);
    expect(shareWith(picture, [220, 220, 220])).toBeGreaterThan(0.1);
  });

  test('the preview follows every choice, and the choices are there the next time', async ({
    editor,
    page,
  }) => {
    await openStrips(editor, 'festival_colored');
    await zoomIn(editor);
    const dialog = await openDialog(editor);
    const preview = dialog.getByRole('img', { name: 'Preview' });
    const proportions = async () => {
      const { width, height } = await boxOf(preview);
      return width / height;
    };
    await expect.poll(proportions).toBeCloseTo(1, 1);
    await expect(dialog.getByRole('radio', { name: /^Medium PNG/ })).toBeChecked();
    await dialog.getByRole('radio', { name: 'What is in view' }).click();
    await expect.poll(proportions).toBeGreaterThan(1.3);
    await dialog.getByRole('radio', { name: /^SVG/ }).click();
    await expect(dialog).toContainText('.svg');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(editor.button('Export image')).toBeFocused();

    await openDialog(editor);
    await expect(dialog.getByRole('radio', { name: 'What is in view' })).toBeChecked();
    await expect(dialog.getByRole('radio', { name: /^SVG/ })).toBeChecked();
  });

  test('Enter saves under the typed name, as far as a file can have it', async ({ editor, page }) => {
    await openStrips(editor, 'festival');
    await nameField(page).fill('<Tom> & Ünal 星');
    await nameField(page).press('Enter');
    const dialog = await openDialog(editor);
    const name = dialog.getByRole('textbox', { name: 'Name' });
    await expect(name).toBeFocused();
    await expect(name).toHaveValue('-Tom- & Ünal 星');
    await name.fill(' ');
    await name.press('Enter');
    await expect(dialog).toContainText('Type a name for the file.');
    await expect(name).toBeFocused();
    await dialog.getByRole('radio', { name: /^SVG/ }).click();
    // The ending is there already, but someone may type it anyway.
    await name.fill('a/b: "ü" & 星.svg');
    const { name: file, bytes } = await pictureBy(page, () => name.press('Enter'));
    expect(file).toBe('a-b- -ü- & 星.svg');
    await expect(editor.notice).toContainText('Downloaded as “a-b- -ü- & 星.svg”.');
    expect(bytes.toString('utf8')).toContain('<title>-Tom- &amp; Ünal 星</title>');
    expect((await readPicture(bytes)).width).toBeGreaterThan(300);
  });

  test('without strips there is nothing to save', async ({ editor, page }) => {
    await openStrips(editor, 'festival');
    await expect(editor.button('Export image')).toBeEnabled();
    await switchTo(page, 'Tiles');
    await editor.canvas.focus();
    await page.keyboard.press('n');
    await switchTo(page, 'Strips');
    await expect(editor.button('Export image')).toBeDisabled();
  });
});

test.describe('a picture that is too large for the browser', () => {
  const MESSAGE = 'This picture is too large for your browser. Pick a smaller size.';

  for (const [name, fails] of [
    ['gives nothing', () => (HTMLCanvasElement.prototype.toBlob = (use) => use(null))],
    [
      'throws an error',
      () => {
        HTMLCanvasElement.prototype.toBlob = () => {
          throw new DOMException('Too large', 'InvalidStateError');
        };
      },
    ],
  ] as const) {
    test(`it says so if the browser ${name}, and an SVG still works`, async ({ editor, page }) => {
      await page.addInitScript(fails);
      await openStrips(editor, 'festival');
      const dialog = await openDialog(editor);
      await dialog.getByRole('radio', { name: /^Very large PNG/ }).click();
      await saveIn(dialog).click();
      await expect(dialog).toContainText(MESSAGE);
      await dialog.getByRole('radio', { name: /^SVG/ }).click();
      await expect(dialog).not.toContainText(MESSAGE);
      expect((await pictureBy(page, () => saveIn(dialog).click())).name).toBe('festival.svg');
    });
  }
});

test.describe('while a picture is being drawn', () => {
  // Until the test lets go of it.
  test.beforeEach(({ page }) =>
    page.addInitScript(() => {
      const { toBlob } = HTMLCanvasElement.prototype;
      // The test can be quicker than the page.
      const signal = new Promise((resolve) => window.addEventListener('go on', resolve, { once: true }));
      HTMLCanvasElement.prototype.toBlob = function (...options) {
        void signal.then(() => toBlob.apply(this, options));
      };
    }),
  );
  const goOn = ({ page }: EditorPage) => page.evaluate(() => window.dispatchEvent(new Event('go on')));

  test('it says so, and saves only once', async ({ editor, page }) => {
    await openStrips(editor, 'festival');
    const dialog = await openDialog(editor);
    let downloads = 0;
    page.on('download', () => downloads++);
    const name = dialog.getByRole('textbox', { name: 'Name' });
    await name.press('Enter');
    await name.press('Enter');
    await expect(dialog.getByText('Drawing the picture…')).toBeVisible();
    await expect(saveIn(dialog)).toBeDisabled();
    await goOn(editor);
    await expect(dialog).toBeHidden();
    await expect(editor.notice).toContainText('Downloaded as “festival.png”.');
    expect(downloads).toBe(1);
  });

  test('someone can change their mind', async ({ editor, page }) => {
    await openStrips(editor, 'festival');
    const dialog = await openDialog(editor);
    let downloads = 0;
    page.on('download', () => downloads++);
    await saveIn(dialog).click();
    await expect(dialog.getByText('Drawing the picture…')).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toBeHidden();
    await goOn(editor);
    // The next one is saved, and nothing before it.
    await openDialog(editor);
    await dialog.getByRole('radio', { name: /^SVG/ }).click();
    expect((await pictureBy(page, () => saveIn(dialog).click())).name).toBe('festival.svg');
    expect(downloads).toBe(1);
  });
});

test('on a phone, everything can be reached', async ({ editor, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openStrips(editor, 'festival');
  await slider(editor, 'Extension').scrollIntoViewIfNeeded();
  const dialog = await openDialog(editor);
  await dialog.getByRole('radio', { name: /^SVG/ }).click();
  const { x, width, y, height } = await boxOf(dialog);
  expect(x).toBeGreaterThanOrEqual(0);
  expect(x + width).toBeLessThanOrEqual(390);
  expect(y + height).toBeLessThanOrEqual(844);
  expect((await pictureBy(page, () => saveIn(dialog).click())).name).toBe('festival.svg');
});
