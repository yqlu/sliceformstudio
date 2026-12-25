import type { EditorPage, Place } from './support/editorPage.ts';
import { downloadBy } from './support/files.ts';
import { expect, TOOL_CRASH, test } from './support/test.ts';

/** Between the design and the corner of the canvas. */
async function emptyPlace(editor: EditorPage): Promise<Place> {
  const { x, y } = await editor.canvasBox();
  return { x: x + 40, y: y + 40 };
}
/** What gestures change shows up a moment later. */
const settled = (editor: EditorPage) => editor.page.waitForTimeout(250);

test('dragging empty canvas moves the view, and that is no step to undo', async ({ editor }) => {
  await editor.open('girih_ii');
  const [before, from] = [await editor.tile(0), await emptyPlace(editor)];
  await editor.drag(from, { x: from.x + 120, y: from.y + 70 });
  await settled(editor);
  const after = await editor.tile(0);
  expect(after.middle.x - before.middle.x).toBeCloseTo(120, 0);
  expect(after.middle.y - before.middle.y).toBeCloseTo(70, 0);
  await expect(editor.button('Undo')).toBeDisabled();
});

test('the view can be moved from a tile too, with the middle button or the space bar', async ({
  editor,
  page,
}) => {
  await editor.open('girih_ii');
  const before = await editor.tile(0);
  await page.mouse.move(before.middle.x, before.middle.y);
  await page.mouse.down({ button: 'middle' });
  await page.mouse.move(before.middle.x + 60, before.middle.y, { steps: 5 });
  await page.mouse.up({ button: 'middle' });
  await page.keyboard.down('Space');
  await editor.drag(
    { x: before.middle.x + 60, y: before.middle.y },
    { x: before.middle.x + 60, y: before.middle.y + 50 },
  );
  await page.keyboard.up('Space');
  await settled(editor);
  const after = await editor.tile(0);
  expect(after.middle.x - before.middle.x).toBeCloseTo(60, 0);
  expect(after.middle.y - before.middle.y).toBeCloseTo(50, 0);
  await expect(editor.button('Undo')).toBeDisabled();
});

test('the wheel zooms, and what is under the mouse stays there', async ({ editor, page }) => {
  await editor.open('girih_ii');
  const zoom = await editor.zoom();
  const { middle } = await editor.tile(0);
  const mouse = { x: Math.round(middle.x) + 30, y: Math.round(middle.y) + 20 };
  await page.mouse.move(mouse.x, mouse.y);
  // Far enough to be drawn again on the way.
  for (let i = 0; i < 8; i++) await page.mouse.wheel(0, -100);
  await settled(editor);
  const factor = 2 ** 1.6;
  expect(await editor.zoom()).toBeCloseTo(zoom * factor, -1);
  const after = await editor.tile(0);
  expect(after.middle.x).toBeCloseTo(mouse.x + (middle.x - mouse.x) * factor, 0);
  expect(after.middle.y).toBeCloseTo(mouse.y + (middle.y - mouse.y) * factor, 0);
});

test('the buttons zoom around the middle', async ({ editor, page }) => {
  await editor.open('girih_ii');
  const { middle } = await editor.canvasBox();
  const [fitted, before] = [await editor.zoom(), await editor.bounds()];
  await editor.button('Zoom in').click();
  expect(await editor.zoom()).toBeCloseTo(fitted * 1.4, -1);
  const after = await editor.bounds();
  expect(after.middle.x).toBeCloseTo(middle.x, 0);
  expect(after.right - after.left).toBeCloseTo((before.right - before.left) * 1.4, 0);
  await editor.zoomButton.click();
  expect(await editor.zoom()).toBe(100);
  await editor.button('Zoom out').click();
  await editor.button('Zoom out').click();
  expect(await editor.zoom()).toBe(51);
  await editor.button('Zoom to fit').click();
  expect(await editor.bounds()).toEqual(before);
  await page.keyboard.press('1');
  expect(await editor.zoom()).toBe(100);
  await page.keyboard.press('0');
  expect(await editor.zoom()).toBe(fitted);
});

test('1:1 keeps what is in the middle, and brings a design back that is out of sight', async ({
  editor,
  page,
}) => {
  await editor.open('girih_ii');
  await editor.canvas.focus();
  const { middle, x, width } = await editor.canvasBox();
  const pan = async (times: number) => {
    for (let i = 0; i < times; i++) await page.keyboard.press('ArrowLeft');
  };
  await pan(3);
  const before = await editor.bounds();
  await page.keyboard.press('1');
  const after = await editor.bounds();
  const factor = (after.right - after.left) / (before.right - before.left);
  expect(factor).toBeGreaterThan(1.05);
  expect(after.middle.x - middle.x).toBeCloseTo((before.middle.x - middle.x) * factor, 0);

  for (const press of [() => page.keyboard.press('1'), () => editor.zoomButton.click()]) {
    await editor.canvas.focus();
    await pan(20);
    expect((await editor.bounds()).left).toBeGreaterThan(x + width);
    await press();
    const back = (await editor.bounds()).middle;
    expect(back.x).toBeCloseTo(middle.x, 0);
    expect(back.y).toBeCloseTo(middle.y, 0);
  }
});

test('the keys for the zoom work in the panel too, but not while someone types', async ({ editor, page }) => {
  await editor.open('girih_ii');
  await editor.pencil(0).click();
  await expect(page.getByRole('region', { name: 'Decagon' })).toBeFocused();
  const fitted = await editor.zoom();
  await page.keyboard.press('1');
  await expect.poll(() => editor.zoom()).toBe(100);
  await page.getByRole('slider', { name: 'Angle' }).focus();
  await page.keyboard.press('0');
  await expect.poll(() => editor.zoom()).toBe(fitted);
  await page.getByRole('textbox', { name: 'Angle' }).fill('4');
  await page.keyboard.press('1');
  await expect(page.getByRole('textbox', { name: 'Angle' })).toHaveValue('41');
  expect(await editor.zoom()).toBe(fitted);
});

test('the zoom goes from 2% to 2000%', async ({ editor, page }) => {
  await editor.open('girih_ii');
  for (let i = 0; i < 14; i++) await page.keyboard.press('-');
  expect(await editor.zoom()).toBe(2);
  for (let i = 0; i < 24; i++) await page.keyboard.press('+');
  expect(await editor.zoom()).toBe(2000);
});

test('a saved file has the view', async ({ editor, page }) => {
  await editor.open('girih_ii');
  await page.keyboard.press('1');
  const { text } = await downloadBy(page, () => page.keyboard.press('Control+s'));
  expect(JSON.parse(text).view).toMatchObject({ a: 1, d: 1 });
});

test('arrow keys move the view while the keyboard is on the canvas', async ({ editor, page }) => {
  await editor.open('girih_ii');
  const before = await editor.bounds();
  await page.keyboard.press('ArrowRight');
  await editor.canvas.focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowUp');
  await editor.button('Zoom in').focus();
  await page.keyboard.press('ArrowDown');
  const after = await editor.bounds();
  expect(after.middle.x - before.middle.x).toBeCloseTo(-160, 0);
  expect(after.middle.y - before.middle.y).toBeCloseTo(80, 0);
});

test('when the canvas gets another size, all of the design stays in view', async ({ editor, page }) => {
  await editor.open('girih_ii');
  await page.setViewportSize({ width: 1024, height: 600 });
  await settled(editor);
  const [bounds, canvas] = [await editor.bounds(), await editor.canvasBox()];
  expect(bounds.top).toBeGreaterThan(canvas.y);
  expect(bounds.bottom).toBeLessThan(canvas.y + canvas.height);
  expect(bounds.middle.x).toBeCloseTo(canvas.middle.x, 0);
});

test('after panning and zooming, what was in the middle stays there when a panel opens', async ({
  editor,
  browserName,
}) => {
  test.skip(browserName === 'firefox', TOOL_CRASH);
  await editor.open('girih_ii');
  await editor.button('Zoom in').click();
  const before = await editor.bounds();
  await editor.pencil(0).click();
  await editor.page.getByRole('heading', { name: 'Decagon' }).waitFor();
  await settled(editor);
  const [after, canvas] = [await editor.bounds(), await editor.canvasBox()];
  expect(after.right - after.left).toBeCloseTo(before.right - before.left, 0);
  expect(after.middle.x).toBeCloseTo(canvas.middle.x, 0);
});

test.describe('with fingers', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Only Chromium has fingers for tests');
  test.use({ hasTouch: true });

  test('one moves the view and two zoom it', async ({ editor }) => {
    await editor.open('girih_ii');
    const [before, from] = [await editor.bounds(), await emptyPlace(editor)];
    await editor.touch([{ from, to: { x: from.x + 50, y: from.y + 30 } }]);
    await settled(editor);
    const moved = await editor.bounds();
    expect(moved.middle.x - before.middle.x).toBeCloseTo(50, 0);
    expect(moved.middle.y - before.middle.y).toBeCloseTo(30, 0);

    // On tiles, where one finger would move the group.
    const { x, y } = moved.middle;
    await editor.touch([
      { from: { x: x - 50, y }, to: { x: x - 100, y } },
      { from: { x: x + 50, y }, to: { x: x + 100, y } },
    ]);
    await settled(editor);
    const pinched = await editor.bounds();
    expect(pinched.right - pinched.left).toBeCloseTo((moved.right - moved.left) * 2, -1);
    expect(pinched.middle.x).toBeCloseTo(x, 0);
    await expect(editor.button('Undo')).toBeDisabled();
  });

  test('one that rests beside the canvas doesn’t count', async ({ editor }) => {
    await editor.open('girih_ii');
    const [before, from] = [await editor.bounds(), await emptyPlace(editor)];
    const thumb = { x: 100, y: 500 };
    await editor.touch([
      { from: thumb, to: thumb },
      { from, to: { x: from.x + 50, y: from.y + 30 } },
    ]);
    await settled(editor);
    const moved = await editor.bounds();
    expect(moved.middle.x - before.middle.x).toBeCloseTo(50, 0);
    expect(moved.middle.y - before.middle.y).toBeCloseTo(30, 0);
    expect(moved.right - moved.left).toBeCloseTo(before.right - before.left, 0);
    // The buttons go on from there.
    const zoom = await editor.zoom();
    await editor.button('Zoom in').tap();
    expect(await editor.zoom()).toBeCloseTo(zoom * 1.4, -1);
    const larger = await editor.bounds();
    expect(larger.right - larger.left).toBeCloseTo((before.right - before.left) * 1.4, 0);
  });
});
