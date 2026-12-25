import type { Locator } from '@playwright/test';
import { largeStrata } from '../support/largeDesign.ts';
import { savedText } from '../support/savedFile.ts';
import type { EditorPage } from './support/editorPage.ts';
import { colorsOf, openStrips } from './support/strips.ts';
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
    await expect(field(editor, 'Strip width')).toHaveValue('15');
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
    await expect(colorsOf(editor)).toContainText('fine for a picture, not for cutting');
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
