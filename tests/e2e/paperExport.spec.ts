// The dialog behind "Export" in 3D: pictures of what is there, and a model for other programs.
import type { Locator } from '@playwright/test';
import sharp from 'sharp';
import { readMtl, readObj } from '../support/readObj.ts';
import { readZip } from '../support/readZip.ts';
import { ColorList } from './support/colorList.ts';
import type { EditorPage } from './support/editorPage.ts';
import { openPaper, paperNow, paperPicture, spotIn, test } from './support/paper.ts';
import { difference, type Picture, pictureBy, readPicture } from './support/pictures.ts';
import { switchTo } from './support/strips.ts';
import { expect } from './support/test.ts';

// Then the canvas is as wide as the smallest picture.
test.use({ viewport: { width: 1000, height: 700 } });

const dialogOf = ({ page }: EditorPage) => page.getByRole('dialog', { name: 'Export image or model' });
async function openDialog(editor: EditorPage): Promise<Locator> {
  await editor.button('Export').click();
  return dialogOf(editor);
}
async function save(editor: EditorPage, format: string, part: string | null = 'The whole design') {
  const dialog = await openDialog(editor);
  await dialog.getByRole('radio', { name: new RegExp(`^${format}`) }).click();
  if (part) await dialog.getByRole('radio', { name: part }).click();
  const file = await pictureBy(editor.page, () =>
    dialog.getByRole('button', { name: 'Export', exact: true }).click(),
  );
  await expect(dialog).toBeHidden();
  return file;
}
const RED = 4;

test('a picture of what is in view is what the screen shows', async ({ editor }) => {
  await openPaper(editor, 'festival_colored');
  const { middle } = await editor.canvasBox();
  await editor.drag(middle, { x: middle.x + 80, y: middle.y - 30 });
  await editor.button('Zoom in').click();
  const screen = await paperPicture(editor);
  const { name, bytes } = await save(editor, 'Small PNG', 'What is in view');
  expect(name).toBe('festival_colored.png');
  await expect(editor.notice).toContainText('Downloaded as “festival_colored.png”.');
  const picture = await readPicture(bytes);
  expect([picture.width, picture.height]).toEqual([screen.width, screen.height]);
  expect(difference(picture, screen)).toBeLessThan(0.01);
  // Drawing it leaves the canvas as it was.
  await editor.notice.getByLabel('Close message').click();
  await expect(editor.notice.getByLabel('Close message')).toHaveCount(0);
  expect(difference(await paperPicture(editor), screen)).toBe(0);
});

test('one of the whole design has all of it, also if only a part is in view, and at every size', async ({
  editor,
}) => {
  await openPaper(editor, 'festival_colored');
  for (let i = 0; i < 4; i++) await editor.button('Zoom in').click();
  const medium = (await save(editor, 'Medium PNG')).bytes;
  const picture = await readPicture(medium);
  expect(Math.max(picture.width, picture.height)).toBe(1600);
  // Only table all around it.
  for (let k = 0; k < 100; k++) {
    const [x, y] = [Math.floor((picture.width * k) / 100), Math.floor((picture.height * k) / 100)];
    for (const [left, top] of [
      [x, 5],
      [x, picture.height - 6],
      [5, y],
      [picture.width - 6, y],
    ] as const) {
      const color = picture.at(left, top);
      expect(Math.max(...color) - Math.min(...color), `${left}, ${top}`).toBeLessThan(30);
    }
  }
  // Larger ones are put together from parts, and nobody may see where.
  const large = await sharp((await save(editor, 'Large PNG')).bytes)
    .resize(picture.width, picture.height, { fit: 'fill' })
    .png()
    .toBuffer();
  expect(difference(await readPicture(large), picture)).toBeLessThan(0.01);
});

/** How wide what has a color is, compared with its height */
function proportionsIn({ width, height, at }: Picture): number {
  const [xs, ys]: [number[], number[]] = [[], []];
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      const [red, green, blue] = at(x, y);
      if (Math.max(red, green, blue) - Math.min(red, green, blue) < 90) continue;
      xs.push(x);
      ys.push(y);
    }
  }
  const spread = (all: number[]) => {
    all.sort((a, b) => a - b);
    return (all[Math.floor(all.length * 0.99)] ?? 0) - (all[Math.floor(all.length * 0.01)] ?? 0);
  };
  return spread(xs) / spread(ys);
}
test('a picture isn’t squashed if the window gets another shape while the dialog is open', async ({
  editor,
  page,
}) => {
  await openPaper(editor, 'festival_colored');
  await page.setViewportSize({ width: 1000, height: 560 });
  await paperPicture(editor);
  const dialog = await openDialog(editor);
  await dialog.getByRole('radio', { name: 'What is in view' }).click();
  await dialog.getByRole('radio', { name: /^Small PNG/ }).click();
  await page.setViewportSize({ width: 620, height: 1000 });
  const { bytes } = await pictureBy(page, () =>
    dialog.getByRole('button', { name: 'Export', exact: true }).click(),
  );
  const picture = await readPicture(bytes);
  const screen = await paperPicture(editor);
  expect(proportionsIn(picture) / proportionsIn(screen)).toBeGreaterThan(0.95);
  expect(proportionsIn(picture) / proportionsIn(screen)).toBeLessThan(1.05);
});

test('pictures show what is lifted and gray, and dark mode', async ({ editor, page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await openPaper(editor, 'festival_colored');
  const list = new ColorList(editor);
  await list.brush('Red').click();
  await list.moveAway();
  await paperPicture(editor);
  const picture = await readPicture((await save(editor, 'Medium PNG')).bytes);
  expect(Math.max(...picture.at(5, 5))).toBeLessThan(80);
  expect(spotIn(picture, RED).share).toBeGreaterThan(0.01);
  const purple = 291;
  expect(spotIn(picture, purple).share).toBeLessThan(0.0005);
});

test('a model has an object for each strip, named and colored as in the list, and lifted if it is', async ({
  editor,
}) => {
  await openPaper(editor, 'festival_colored');
  const list = new ColorList(editor);
  const read = async () => {
    const { name, bytes } = await save(editor, 'OBJ', null);
    // Firefox counts files of the same name.
    expect(name).toMatch(/^festival_colored(\(1\))?\.zip$/);
    const [obj, mtl, ...others] = readZip(bytes);
    if (!obj || !mtl) throw new Error('Something is missing');
    expect([obj.name, mtl.name, others]).toEqual(['festival_colored.obj', 'festival_colored.mtl', []]);
    expect(obj.text).toContain('\nmtllib festival_colored.mtl\n');
    return { objects: readObj(obj.text), colors: readMtl(mtl.text) };
  };
  const lowest = ({ corners }: { readonly corners: readonly (readonly number[])[] }) =>
    Math.min(...corners.map(([, y = Number.NaN]) => y));

  const plain = await read();
  const counts = (await list.counts()).map((text) => /^(.+), (\d+) strip/.exec(text)?.slice(1) ?? []);
  for (const [color, count] of counts) {
    if (!color) continue;
    const own = plain.objects.filter(({ material }) => material === color.replaceAll(' ', '_'));
    expect(own, color).toHaveLength(Number(count));
    for (const { name } of own) expect(name).toMatch(new RegExp(`^${color.replaceAll(' ', '_')}_\\d+$`));
  }
  expect(plain.objects).toHaveLength(50);
  expect(new Set(plain.objects.map(({ name }) => name)).size).toBe(50);
  expect(new Set(plain.objects.map(lowest))).toEqual(new Set([0]));
  expect([...plain.colors.keys()].sort()).toEqual(['Orange', 'Purple', 'Red', 'Yellow']);

  await list.brush('Red').click();
  await list.moveAway();
  await paperPicture(editor);
  const lifted = await read();
  expect([...lifted.colors.keys()].sort()).toEqual(['Gray', 'Red']);
  for (const object of lifted.objects) {
    expect(lowest(object) > 0, object.name).toBe(object.material === 'Red');
    expect(object.material).toBe(object.name.startsWith('Red_') ? 'Red' : 'Gray');
  }
});

test('the dialog has the choices that fit, and a preview of them', async ({ editor, page }) => {
  await openPaper(editor, 'festival_colored');
  await editor.button('Zoom in').click();
  await editor.button('Zoom in').click();
  const dialog = await openDialog(editor);
  const preview = dialog.getByRole('img', { name: 'Preview' });
  const proportions = async () => {
    const box = await preview.boundingBox();
    return box ? box.width / box.height : 0;
  };
  await expect.poll(proportions).toBeGreaterThan(1);
  const whole = await preview.getAttribute('src');
  await dialog.getByRole('radio', { name: 'What is in view' }).click();
  await expect.poll(() => preview.getAttribute('src')).not.toBe(whole);
  // A model always has everything.
  await dialog.getByRole('radio', { name: /^OBJ/ }).click();
  await expect(dialog.getByRole('radio', { name: 'What is in view' })).toBeHidden();
  await expect(dialog.getByRole('radio', { name: 'The whole design' })).toBeChecked();
  await expect(dialog).toContainText('.zip');
  await dialog.getByRole('radio', { name: /^Large PNG/ }).click();
  await expect(dialog.getByRole('radio', { name: 'What is in view' })).toBeChecked();
  await dialog.getByRole('radio', { name: /^OBJ/ }).click();
  await page.keyboard.press('Escape');

  // Strips has no OBJ, and 3D no SVG.
  await switchTo(page, 'Strips');
  await editor.button('Export image').click();
  const other = page.getByRole('dialog', { name: 'Export image' });
  await expect(other.getByRole('radio', { name: /^OBJ/ })).toBeHidden();
  await expect(other.getByRole('radio', { name: /^Medium PNG/ })).toBeChecked();
  await other.getByRole('radio', { name: /^SVG/ }).click();
  await page.keyboard.press('Escape');
  await switchTo(page, '3D');
  await openDialog(editor);
  await expect(dialog.getByRole('radio', { name: /^SVG/ })).toBeHidden();
  await expect(dialog.getByRole('radio', { name: /^Medium PNG/ })).toBeChecked();
});

test('a picture that is too large for the browser says so, and a model still works', async ({
  editor,
  page,
}) => {
  // What browsers do with a canvas that is larger than they allow: it is there, but nothing can be drawn on it.
  await page.addInitScript(() => {
    const own = CanvasRenderingContext2D.prototype.fillRect;
    CanvasRenderingContext2D.prototype.fillRect = function (...all) {
      if (this.canvas.width < 5000) own.apply(this, all);
    };
  });
  await openPaper(editor, 'festival_colored');
  const dialog = await openDialog(editor);
  await dialog.getByRole('radio', { name: /^Very large PNG/ }).click();
  await dialog.getByRole('button', { name: 'Export', exact: true }).click();
  await expect(dialog).toContainText('This picture is too large for your browser. Pick a smaller size.');
  await dialog.getByRole('radio', { name: /^OBJ/ }).click();
  const { bytes } = await pictureBy(page, () =>
    dialog.getByRole('button', { name: 'Export', exact: true }).click(),
  );
  expect(readZip(bytes)).toHaveLength(2);
});

test('a large picture says how far it is, and closing the dialog stops it', async ({ editor, page }) => {
  await openPaper(editor, 'festival_colored');
  let downloads = 0;
  page.on('download', () => downloads++);
  const dialog = await openDialog(editor);
  await dialog.getByRole('radio', { name: /^Very large PNG/ }).click();
  await dialog.getByRole('button', { name: 'Export', exact: true }).click();
  await expect(dialog).toContainText(/Drawing the picture… \d+%/);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await paperPicture(editor);
  const { drawn } = await paperNow(editor);
  await page.waitForTimeout(500);
  expect((await paperNow(editor)).drawn).toBe(drawn);
  expect(downloads).toBe(0);
});
