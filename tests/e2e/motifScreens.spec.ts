import type { Locator } from '@playwright/test';
import { MotifPanel } from './support/motifPanel.ts';
import { expect, test } from './support/test.ts';

for (const [name, width, height] of [
  ['a phone', 390, 844],
  ['a tablet', 768, 1024],
  ['a small laptop', 1024, 768],
] as const) {
  test(`on ${name}, all of the design is next to the panel, and nothing is cut off`, async ({
    editor,
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await editor.open('kaleidoscope');
    const panel = new MotifPanel(editor);
    await panel.open(3);
    const box = await page.locator('aside').boundingBox();
    if (!box) throw new Error('There is no panel');
    await expect
      .poll(async () => {
        const { left, right, top, bottom } = await editor.bounds();
        const isBeside = right <= box.x || left >= box.x + box.width || bottom <= box.y;
        return isBeside && left >= 0 && right <= width && top >= 0 && right - left > 250;
      })
      .toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    for (const button of [panel.apply, panel.cancel]) await expect(button).toBeInViewport({ ratio: 1 });
    await expect(panel.motif('Custom')).toBeInViewport({ ratio: 1 });
    await expect(panel.drawing).toBeInViewport({ ratio: 0.9 });
    // The drawing stays while someone goes through the settings.
    await panel.section('Offsets').scrollIntoViewIfNeeded();
    await expect(panel.drawing).toBeInViewport({ ratio: 0.9 });
  });
}

/** Everything that can be set for a Custom motif, with both parts of the settings open. */
async function customSettings(panel: MotifPanel) {
  await panel.open(3);
  await expect(panel.motif('Custom')).toBeChecked();
  for (const name of ['Edges', 'Offsets']) await panel.section(name).click();
  await expect(panel.field('End offset')).toBeAttached();
  const { region } = panel;
  return region
    .locator('summary, input:not([type=range], [type=radio]), [role=radio], button')
    .and(region.locator(':not([role=radiogroup][aria-label=Motif] *, footer *, [aria-label=Close])'));
}

/** Scrolls to something. True if nothing lies on top of it then. */
const fitsIntoView = (setting: Locator): Promise<boolean> =>
  setting.evaluate((element) => {
    element.scrollIntoView({ block: 'center' });
    const { left, width, top, bottom } = element.getBoundingClientRect();
    return [top + 2, bottom - 2].every((y) =>
      element.contains(document.elementFromPoint(left + width / 2, y)),
    );
  });

for (const [name, width, height] of [
  ['a phone with the bars of its browser', 375, 553],
  ['a phone on its side', 844, 390],
  ['a laptop at 200%', 720, 450],
  ['a laptop with a low window at 200%', 768, 365],
] as const) {
  test(`on ${name}, all settings can be brought into view`, async ({ editor, page }) => {
    await page.setViewportSize({ width, height });
    await editor.open('kaleidoscope');
    const panel = new MotifPanel(editor);
    const settings = await (await customSettings(panel)).all();
    expect(settings).toHaveLength(19);
    for (const setting of settings) expect(await fitsIntoView(setting), String(setting)).toBe(true);
    await panel.motif('Star').click();
    for (const slider of ['Angle', 'Depth']) expect(await fitsIntoView(panel.field(slider))).toBe(true);
  });
}

for (const [width, height] of [
  [1440, 900],
  [1024, 768],
  [885, 970],
  [390, 844],
] as const) {
  test(`going backwards, the keyboard never hides behind the drawing at ${width}x${height}`, async ({
    editor,
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await editor.open('kaleidoscope');
    const panel = new MotifPanel(editor);
    await customSettings(panel);
    await panel.cancel.focus();
    const visited: string[] = [];
    for (;;) {
      await page.keyboard.press('Shift+Tab');
      const { isInDrawing, name, top, bottom } = await panel.drawing.evaluate((drawing) => {
        const element = document.activeElement;
        const box = element?.closest('label') ?? element;
        return {
          isInDrawing: drawing.contains(element),
          name: element?.getAttribute('aria-label') ?? element?.textContent ?? '',
          top: box?.getBoundingClientRect().top ?? 0,
          bottom: drawing.getBoundingClientRect().bottom,
        };
      });
      if (isInDrawing) break;
      expect(top, `${name}, stop ${visited.length}`).toBeGreaterThanOrEqual(bottom);
      visited.push(name);
    }
    expect(visited.length).toBeGreaterThan(15);
  });
}

test.describe('with fingers', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Only Chromium has fingers for tests');
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('motifs are tapped, and control points and sliders are dragged', async ({ editor, page }) => {
    await editor.open('girih_ii');
    const panel = new MotifPanel(editor);
    const before = await panel.strands(0);
    await editor.pencil(0).tap();
    const middle = async (name: string) => {
      const box = await panel.slider(name).boundingBox();
      if (!box) throw new Error('It isn’t on the screen');
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    };
    const thumb = await middle('Angle');
    await editor.touch([{ from: thumb, to: { x: thumb.x + 60, y: thumb.y } }]);
    await expect(panel.field('Angle')).not.toHaveValue('55');
    await expect.poll(() => panel.strands(0)).not.toEqual(before);

    // The browser takes no tap right after a drag.
    await page.waitForTimeout(500);
    await panel.motif('Custom').tap();
    await expect(panel.motif('Custom')).toBeChecked();
    const custom = await panel.strands(0);
    const from = await middle('Control handle 1');
    // Not right on it, as fingers are.
    const to = { x: from.x + 20, y: from.y - 25 };
    await editor.touch([{ from: { x: from.x + 14, y: from.y + 10 }, to: { x: to.x + 14, y: to.y + 10 } }]);
    const after = await middle('Control handle 1');
    expect(Math.hypot(after.x - to.x, after.y - to.y)).toBeLessThan(2);
    await expect.poll(() => panel.strands(0)).not.toEqual(custom);
    for (const button of [panel.apply, panel.cancel]) {
      expect((await button.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    }
  });
});

test('the keyboard reaches everything in the panel, and shows where it is', async ({ editor, page }) => {
  await editor.open('kaleidoscope');
  const panel = new MotifPanel(editor);
  await panel.open(3);
  await panel.section('Edges').click();
  await panel.region.focus();
  const reached: string[] = [];
  for (;;) {
    await page.keyboard.press('Tab');
    const focused = await panel.region.evaluate((region) => {
      const element = document.activeElement;
      if (!element || !region.contains(element)) return null;
      // Some show it on a part of themselves or on what is around them.
      const shown = [element, ...element.children, element.parentElement].some((part) => {
        if (!part) return false;
        const { outlineStyle, outlineWidth, stroke } = getComputedStyle(part);
        const isRing = part.getAttribute('r') === '10' && stroke === 'rgb(29, 95, 209)';
        return isRing || (outlineStyle !== 'none' && Number.parseFloat(outlineWidth) >= 2);
      });
      const label = element.getAttribute('aria-label') ?? element.textContent?.trim();
      const { labels } = element instanceof HTMLInputElement ? element : { labels: null };
      return { name: label || labels?.[0]?.textContent || element.closest('label')?.textContent, shown };
    });
    if (!focused) break;
    expect(focused.name, `name of stop ${reached.length}`).toBeTruthy();
    expect(focused.shown, `focus on ${focused.name}`).toBe(true);
    reached.push(focused.name ?? '');
  }
  expect(
    reached.map((name) => name.replace(/(Mirror symmetry by extending rays|Edges|Offsets).*/, '$1')),
  ).toEqual([
    'Close',
    'Custom',
    'Control handle 1 of pattern 1',
    'Add',
    'Delete',
    'Change pattern 1 too',
    'Pattern 112 strands',
    'Change pattern 2 too',
    'Pattern 212 strands',
    'Control handles',
    'Control handles',
    'Mirror symmetry by extending rays',
    'Edges',
    'By a rule',
    'Span',
    'Span',
    'Interval',
    'Interval',
    'First edge',
    'First edge',
    'Offsets',
    'Cancel',
    'Apply',
  ]);
});

test('a mouse that lies where the panel opens tries nothing out until it moves', async ({ editor, page }) => {
  // The panel takes the place of the palette here, so it opens under the mouse that has just clicked there.
  await page.setViewportSize({ width: 885, height: 970 });
  await editor.open();
  await editor.button('Decagons').click();
  const panel = new MotifPanel(editor);
  const before = await panel.strands(0);
  expect(before.length).toBeGreaterThan(0);
  await panel.open(0);
  const pencilPlace = await page.evaluate(() => document.querySelectorAll('[role=radio]:hover').length);
  expect(pencilPlace, 'The mouse has to be on one of the motifs').toBe(1);
  await page.waitForTimeout(100);
  expect(await panel.strands(0)).toEqual(before);
  const box = await panel.motif('No motif').boundingBox();
  if (!box) throw new Error('There is no such motif');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await expect.poll(() => panel.strands(0)).toEqual([]);
});

test('Delete and N in the panel leave the canvas alone, and Ctrl+Z still works', async ({ editor, page }) => {
  await editor.open('girih_ii');
  const { middle } = await editor.tile(0);
  await page.mouse.dblclick(middle.x, middle.y);
  const panel = new MotifPanel(editor);
  await panel.drawing.waitFor();
  const tiles = (await editor.groups()).flat().length;
  await panel.slider('Angle').focus();
  for (const key of ['Delete', 'Backspace', 'n', 'd', 'g']) await page.keyboard.press(key);
  expect((await editor.groups()).map((group) => group.length)).toEqual([tiles]);
  await expect(editor.button('Undo')).toBeDisabled();
  const before = await panel.field('Angle').inputValue();
  await page.keyboard.press('ArrowRight');
  await expect(panel.field('Angle')).not.toHaveValue(before);
  // The editor learns of the step with the next frame.
  await expect(editor.button('Undo')).toBeEnabled();
  await page.keyboard.press('Control+z');
  await expect(panel.field('Angle')).toHaveValue(before);
});
