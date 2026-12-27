import { ColorList } from './support/colorList.ts';
import { devTools } from './support/devTools.ts';
import { openStrips, stripsOf } from './support/strips.ts';
import { expect, test } from './support/test.ts';
import { at } from './support/tileParts.ts';

test.skip(({ browserName }) => browserName !== 'chromium', 'Only Chromium has fingers for tests');
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

const YELLOW = 'rgb(255, 235, 59)';

test('the picker leaves the canvas in view, where each choice can be seen', async ({ editor }) => {
  const list = new ColorList(editor);
  await openStrips(editor, 'festival_colored');
  await list.pencil('Red').tap();
  const [picker, canvas] = [await list.picker.boundingBox(), await editor.canvasBox()];
  expect(picker?.y).toBeGreaterThan(canvas.y + canvas.height - 1);
  expect((picker?.y ?? 0) + (picker?.height ?? 0)).toBeLessThanOrEqual(844);
  // As large as a finger needs, and there are more of them further down.
  const swatch = await list.swatch('Red').boundingBox();
  expect(Math.min(swatch?.width ?? 0, swatch?.height ?? 0)).toBeGreaterThanOrEqual(43);
  await list.swatch('Teal').scrollIntoViewIfNeeded();
  await list.swatch('Teal').tap();
  await expect.poll(async () => (await list.counts())[0]).toBe('Teal, 8 strips');
  // A finger doesn't point at anything, so all other strips keep their color.
  expect(await list.pointedOut()).toEqual([]);
  // The next time, it begins where the color is.
  await list.pencil('Teal').tap();
  await expect(list.picker).toHaveCount(0);
  await list.pencil('Teal').tap();
  await expect(list.swatch('Teal')).toBeInViewport();
});

test('the longest names have room in the field', async ({ editor }) => {
  const list = new ColorList(editor);
  await openStrips(editor, 'festival_colored');
  await list.pencil('Red').tap();
  for (const name of ['Deep Orange 700', 'Deep Purple 300', 'Light Green 900']) {
    await list.swatch(name).scrollIntoViewIfNeeded();
    await list.swatch(name).tap();
    await expect(list.field).toHaveValue(name);
    const [text, room] = await list.field.evaluate((field) => [field.scrollWidth, field.clientWidth]);
    expect(text, name).toBe(room);
  }
});

test('a finger shows what the square does to the strips for as long as it is there', async ({
  editor,
  page,
}) => {
  const list = new ColorList(editor);
  await openStrips(editor, 'festival_colored');
  await list.pencil('Red').tap();
  const square = list.picker.getByRole('slider', { name: 'Color' });
  await square.scrollIntoViewIfNeeded();
  const box = await square.boundingBox();
  if (!box) throw new Error('There is no square');
  const client = await devTools(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number) =>
    client.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: x === undefined ? [] : [{ x: box.x + x, y: box.y + 30 }],
    });
  await touch('touchStart', 20);
  for (const x of [30, 40, 50]) await touch('touchMove', x);
  await expect.poll(async () => (await list.pointedOut()).length).toBe(8);
  await touch('touchEnd');
  await expect.poll(() => list.pointedOut()).toEqual([]);
  expect((await list.counts())[0]).toMatch(/^#\w+, 8 strips$/);
});

test('a tap on a card or a row points at nothing', async ({ editor }) => {
  const list = new ColorList(editor);
  await openStrips(editor, 'festival_colored');
  await list.brush('Yellow').tap();
  await expect(list.brush('Yellow')).toHaveAttribute('aria-pressed', 'true');
  await list.caret('Red').tap();
  await list.row(30).tap();
  expect(await list.pointedOut()).toEqual([]);
});

test('a finger that stays on a row picks it up, and one that swipes scrolls', async ({ editor, page }) => {
  const list = new ColorList(editor);
  await openStrips(editor, 'festival_colored');
  await list.caret('Red').tap();
  const box = await list.row(29).boundingBox();
  if (!box) throw new Error('There is no row');
  const [x, y] = [box.x + 60, box.y + box.height / 2];
  const client = await devTools(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', height?: number) =>
    client.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: height === undefined ? [] : [{ x, y: height }],
    });
  await touch('touchStart', y);
  await expect(list.landing).toHaveCount(1);
  await expect.poll(() => list.pointedOut()).toEqual([29]);
  for (let step = 1; step <= 6; step++) await touch('touchMove', y + step * 15);
  await expect.poll(async () => at(await list.listed(), 0).slice(0, 5)).toEqual(['Red', 30, 31, 28, 0]);
  await touch('touchEnd');
  await expect.poll(async () => at(await list.listed(), 0).slice(0, 5)).toEqual(['Red', 30, 31, 28, 29]);
  await expect.poll(() => list.pointedOut()).toEqual([]);

  const order = await list.listed();
  await editor.touch([{ from: { x, y }, to: { x, y: y - 60 } }]);
  await expect.poll(() => list.region.evaluate(({ scrollTop }) => scrollTop)).toBeGreaterThan(20);
  expect(await list.listed()).toEqual(order);
});

test('a tap on a strip closes the picker and paints', async ({ editor, page }) => {
  const list = new ColorList(editor);
  await openStrips(editor, 'festival');
  await list.otherColor.tap();
  await list.swatch('Yellow').scrollIntoViewIfNeeded();
  await list.swatch('Yellow').tap();
  // Above the buttons for the zoom.
  const { middle } = await editor.canvasBox();
  const strip = (await stripsOf(editor)).findIndex(({ on }) => on.y < middle.y);
  const { on } = at(await stripsOf(editor), strip);
  await page.touchscreen.tap(on.x, on.y);
  await expect(list.picker).toHaveCount(0);
  await expect.poll(async () => at(await stripsOf(editor), strip).color).toBe(YELLOW);
});
