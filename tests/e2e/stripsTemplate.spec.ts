import type { Locator } from '@playwright/test';
import { defined } from '../../src/core/brand.ts';
import { type ReadTemplate, readTemplate } from '../support/readTemplate.ts';
import { recordedScenario } from '../support/recordings.ts';
import type { EditorPage, Place } from './support/editorPage.ts';
import { downloadBy } from './support/files.ts';
import { colorsOf, openStrips, switchTo } from './support/strips.ts';
import { expect, test } from './support/test.ts';
import { far } from './support/tileParts.ts';

/** With the scissors on the card of a color. */
async function openTemplate(editor: EditorPage, color: string): Promise<Locator> {
  const card = colorsOf(editor).getByRole('listitem').filter({ hasText: color }).first();
  const scissors = card.getByRole('button', { name: 'Cutting template' });
  await card.waitFor();
  test.fixme((await scissors.count()) === 0, 'Waits for the cards of colors, which have the scissors');
  await scissors.click();
  const dialog = editor.page.getByRole('dialog', { name: /^Cutting template: / });
  await dialog.waitFor();
  return dialog;
}

const field = (dialog: Locator, name: string) => dialog.getByRole('textbox', { name, exact: true });
/** Types a number as someone does, who then goes on. */
async function enter(dialog: Locator, name: string, text: string): Promise<void> {
  await field(dialog, name).fill(text);
  await field(dialog, name).press('Enter');
}
const preview = (dialog: Locator) => dialog.getByRole('region', { name: 'Preview of the sheet' });
const download = (dialog: Locator) =>
  downloadBy(dialog.page(), () => dialog.getByRole('button', { name: 'Download' }).click());

/** What the numbers below the preview say. */
const numberFor = (dialog: Locator, term: string) =>
  dialog.getByRole('term').filter({ hasText: term }).locator('xpath=following-sibling::dd');

/** A corner of the sheet on the screen. */
async function sheetCorner(dialog: Locator, corner: 'start' | 'end'): Promise<Place> {
  const { x, y, width, height } = defined(await preview(dialog).locator('rect').boundingBox(), 'sheet');
  return corner === 'start' ? { x, y } : { x: x + width, y: y + height };
}
async function middleOf(part: Locator): Promise<Place> {
  const { x, y, width, height } = defined(await part.boundingBox(), 'box');
  return { x: x + width / 2, y: y + height / 2 };
}
const linesOf = ({ groups }: ReadTemplate, id: string) =>
  defined(
    groups.find((group) => group.id === id),
    id,
  ).paths;

test('a design with edges that are only linked has the size of its flat drawing', async ({ editor }) => {
  await openStrips(editor, 'rampart_colored');
  const dialog = await openTemplate(editor, 'Red');
  await expect(numberFor(dialog, 'Laid flat')).toContainText(' mm high');
  await expect(numberFor(dialog, 'Finished piece')).toHaveCount(0);
});

test('the template of a color has its strips, says what they need, and becomes a file', async ({
  editor,
}) => {
  await openStrips(editor, 'festival_colored');
  const dialog = await openTemplate(editor, 'Yellow');
  await expect(dialog).toHaveAccessibleName('Cutting template: Yellow');
  await expect(dialog).toHaveAccessibleDescription(
    /Black lines are slits.* stays attached at two corners\.$/,
  );
  await expect(numberFor(dialog, 'Strips')).toHaveText('16');
  await expect(numberFor(dialog, 'Longest strip')).toHaveText('378.5 mm');
  await expect(numberFor(dialog, 'Shortest distance between cuts')).toHaveText('3.1 mm');
  await expect(numberFor(dialog, 'Finished piece')).toHaveText('217.6 × 217.6 mm, 4.2 mm high');
  await expect(dialog.getByText('All 16 strips fit on the sheet.')).toBeVisible();

  await expect(field(dialog, 'File name')).toHaveValue('festival_colored_yellow');
  const { name, text } = await download(dialog);
  expect(name).toBe('festival_colored_yellow.svg');
  const file = readTemplate(text);
  expect([file.width, file.height, ...file.viewBox]).toEqual([812.8, 457.2, 0, 0, 2880, 1620]);
  expect(linesOf(file, 'outlines')).toHaveLength(16);
  const right = Math.max(...linesOf(file, 'outlines').flatMap((strip) => strip.map(({ to }) => to.x)));
  expect(((right - 5) / 90) * 25.4).toBeCloseTo(378.5, 1);
  await expect(dialog).toBeHidden();
  await expect(editor.notice).toContainText('Saved as “festival_colored_yellow.svg”.');
});

test('the browser can read the file', async ({ editor, page }) => {
  await openStrips(editor, 'festival_colored');
  const { text } = await download(await openTemplate(editor, 'Yellow'));
  const size = await page.evaluate(async (svg) => {
    const { documentElement: root } = new DOMParser().parseFromString(svg, 'image/svg+xml');
    const image = new Image();
    image.src = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    await image.decode();
    return { root: root.nodeName, width: image.naturalWidth, height: image.naturalHeight };
  }, text);
  // Browsers count 96 px to an inch.
  expect(size).toEqual({ root: 'svg', width: 32 * 96, height: 18 * 96 });
});

test('Enter in the name saves the file under that name', async ({ editor, page }) => {
  await openStrips(editor, 'festival_colored');
  const dialog = await openTemplate(editor, 'Purple');
  const name = field(dialog, 'File name');
  await expect(name).toHaveValue('festival_colored_purple');
  await name.fill('');
  await name.press('Enter');
  await expect(dialog.getByText('Type a name for the file.')).toBeVisible();
  await expect(name).toBeFocused();
  // Forbidden on Windows, and with an ending that it gets anyway.
  await name.fill('a/b.svg');
  await expect(dialog.getByText('Type a name for the file.')).toBeHidden();
  expect((await downloadBy(page, () => name.press('Enter'))).name).toBe('a-b.svg');
  await expect(dialog).toBeHidden();
  await expect(editor.notice).toContainText('Saved as “a-b.svg”.');
  // The design is still there, and has its own name.
  await expect(editor.canvas.locator('path[data-strip]')).toHaveCount(50);
  await expect(page.getByRole('banner').getByRole('textbox')).toHaveValue('festival_colored');
});

test('the finished piece is as large with every width that strips are drawn with', async ({
  editor,
  page,
}) => {
  await openStrips(editor, 'medallion');
  for (const width of ['0', '15']) {
    await page.getByRole('textbox', { name: 'Strip width', exact: true }).fill(width);
    const dialog = await openTemplate(editor, 'Not painted');
    await expect(numberFor(dialog, 'Finished piece')).toHaveText('69.8 × 69.8 mm, 4.2 mm high');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  }
});

test('strips that aren’t painted have a template too', async ({ editor }) => {
  await openStrips(editor, 'festival');
  const dialog = await openTemplate(editor, 'Not painted');
  await expect(dialog).toHaveAccessibleName('Cutting template: strips that aren’t painted');
  await expect(numberFor(dialog, 'Strips')).toHaveText('50');
  await expect(field(dialog, 'File name')).toHaveValue('festival_not_painted');
});

test('sizes in mm stay as they were typed, in the design and in the file', async ({ editor, page }) => {
  await openStrips(editor, 'festival_colored');
  const dialog = await openTemplate(editor, 'Red');
  await enter(dialog, 'Strip height', '5');
  await enter(dialog, 'Space between strips', '2,5 mm');
  await enter(dialog, 'Width of the sheet', '297');
  await enter(dialog, 'Height of the sheet', '210');
  await expect(field(dialog, 'Strip height')).toHaveValue('5');
  await expect(field(dialog, 'Space between strips')).toHaveValue('2.5');
  await expect(field(dialog, 'Width of the sheet')).toHaveValue('297');
  await expect(field(dialog, 'Height of the sheet')).toHaveValue('210');
  await expect(numberFor(dialog, 'Finished piece')).toContainText('5 mm high');
  await expect(dialog.getByRole('combobox', { name: 'Sheet' })).toHaveValue('A4');

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  const again = await openTemplate(editor, 'Red');
  await expect(field(again, 'Strip height')).toHaveValue('5');
  await expect(field(again, 'Width of the sheet')).toHaveValue('297');
  const file = readTemplate((await download(again)).text);
  expect([file.width, file.height]).toEqual([297, 210]);
  const tops = linesOf(file, 'outlines').map((strip) => Math.min(...strip.map(({ from }) => from.y)));
  const [first = 0, second = 0] = tops;
  // Each strip is 5 mm high, and 2.5 mm further there is the next one.
  expect(((second - first) / 90) * 25.4).toBeCloseTo(7.5, 2);

  // Each field is an undo step of its own.
  for (const _ of ['height', 'width', 'space', 'strip height']) await editor.button('Undo').click();
  await expect(editor.button('Undo')).toBeDisabled();
  const before = await openTemplate(editor, 'Red');
  await expect(field(before, 'Strip height')).toHaveValue('4.2');
  await expect(field(before, 'Width of the sheet')).toHaveValue('812.8');
});

test('a number that was typed right before the download counts', async ({ editor }) => {
  await openStrips(editor, 'festival_colored');
  const dialog = await openTemplate(editor, 'Red');
  await field(dialog, 'Width of the sheet').fill('300');
  expect(readTemplate((await download(dialog)).text).width).toBe(300);
});

test.describe('a number that a field can’t have', () => {
  const press = (dialog: Locator) => dialog.getByRole('button', { name: 'Download' }).click();
  const heightOf = (file: ReadTemplate) => {
    const [{ from, to } = { from: { y: 0 }, to: { y: 0 } }] = linesOf(file, 'creases').flat();
    return (Math.abs(to.y - from.y) / 90) * 25.4;
  };

  test('is shown before it gets into a file', async ({ editor, page }) => {
    await openStrips(editor, 'festival_colored');
    const dialog = await openTemplate(editor, 'Yellow');
    const downloads: string[] = [];
    page.on('download', (file) => downloads.push(file.suggestedFilename()));
    const tries = [
      ['Scale', '6', '5', 'Scale can be 0.1 to 5 ×, so it is 5 × now.'],
      ['Strip height', '2', '2.8', 'Strip height can be 2.8 to 14.1 mm, so it is 2.8 mm now.'],
      ['Strip height', '20', '14.1', 'Strip height can be 2.8 to 14.1 mm, so it is 14.1 mm now.'],
      // It is that already, but the field says something else.
      ['Strip height', '20', '14.1', 'Strip height can be 2.8 to 14.1 mm, so it is 14.1 mm now.'],
      ['Width of the sheet', '1200', '846.7', 'can be 10 to 846.7 mm, so it is 846.7 mm now.'],
      ['Height of the sheet', '5', '10', 'can be 10 to 846.7 mm, so it is 10 mm now.'],
      ['Height of the sheet', '900', '846.7', 'can be 10 to 846.7 mm, so it is 846.7 mm now.'],
    ] as const;
    for (const [name, typed, taken, message] of tries) {
      await field(dialog, name).fill(typed);
      await press(dialog);
      await expect(dialog.getByText(message)).toBeVisible();
      await expect(field(dialog, name)).toHaveValue(taken);
    }
    // What the file will be like can be seen now.
    await expect(numberFor(dialog, 'Finished piece')).toContainText('14.1 mm high');
    await expect(dialog.getByText('strips are too long for the sheet')).toBeVisible();
    expect(downloads).toEqual([]);

    const file = readTemplate((await download(dialog)).text);
    expect([file.width, file.height]).toEqual([846.667, 846.667]);
    expect(heightOf(file)).toBeCloseTo(14.1, 1);
    await expect(dialog).toBeHidden();
  });

  test('holds up nobody who has seen what it is now', async ({ editor, page }) => {
    await openStrips(editor, 'festival_colored');
    const dialog = await openTemplate(editor, 'Yellow');
    await enter(dialog, 'Strip height', '20');
    await expect(field(dialog, 'Strip height')).toHaveValue('14.1');
    expect(heightOf(readTemplate((await download(dialog)).text))).toBeCloseTo(14.1, 1);

    const again = await openTemplate(editor, 'Yellow');
    await field(again, 'Strip height').fill('2');
    await field(again, 'File name').click();
    await expect(field(again, 'Strip height')).toHaveValue('2.8');
    const { text } = await downloadBy(page, () => page.keyboard.press('Enter'));
    expect(heightOf(readTemplate(text))).toBeCloseTo(2.8, 1);
  });

  test('keeps the dialog open if it is no number at all', async ({ editor, page }) => {
    await openStrips(editor, 'festival_colored');
    const dialog = await openTemplate(editor, 'Yellow');
    const downloads: string[] = [];
    page.on('download', (file) => downloads.push(file.suggestedFilename()));
    await field(dialog, 'Strip height').fill('12x');
    await press(dialog);
    await expect(field(dialog, 'Strip height')).toBeFocused();
    await expect(dialog.getByText('Type a number like 0.5 or 12.')).toBeVisible();
    await field(dialog, 'Strip height').fill('12');
    expect(heightOf(readTemplate((await download(dialog)).text))).toBeCloseTo(12, 1);
    expect(downloads).toHaveLength(1);
  });

  test('is no longer talked about once something else has changed', async ({ editor }) => {
    await openStrips(editor, 'festival_colored');
    const dialog = await openTemplate(editor, 'Yellow');
    await field(dialog, 'Strip height').fill('20');
    await press(dialog);
    const message = dialog.getByText('so it is 14.1 mm now');
    await expect(message).toBeVisible();
    await field(dialog, 'Strip height').fill('10');
    await expect(message).toBeHidden();
    expect(heightOf(readTemplate((await download(dialog)).text))).toBeCloseTo(10, 1);
  });
});

test('undo in the dialog doesn’t change what someone typed behind it', async ({ editor, page }) => {
  await openStrips(editor, 'festival_colored');
  // Nothing behind a dialog has a role.
  const extension = page.getByRole('textbox', { name: 'Extension', exact: true, includeHidden: true });
  await extension.click();
  await page.keyboard.press('Control+a');
  await page.keyboard.type('60');
  await page.keyboard.press('Enter');
  const dialog = await openTemplate(editor, 'Yellow');
  const longest = numberFor(dialog, 'Longest strip');
  await expect(longest).toHaveText('388.6 mm');
  const places = {
    'the dialog': dialog,
    'a button': dialog.getByRole('button', { name: 'Zoom to fit' }),
    'a slider': dialog.getByRole('slider', { name: 'Scale' }),
    'a field without changes': field(dialog, 'File name'),
  };
  for (const [name, place] of Object.entries(places)) {
    await place.focus();
    for (const keys of ['Control+z', 'Control+Shift+z', 'Control+y']) {
      await page.keyboard.press(keys);
      await expect(extension, `${keys} on ${name}`).toHaveValue('60');
      await expect(longest).toHaveText('388.6 mm');
    }
  }
  // What was typed in the dialog can still be undone where it was typed.
  await field(dialog, 'File name').press('End');
  await page.keyboard.type('_2');
  await page.keyboard.press('Control+z');
  await expect(field(dialog, 'File name')).toHaveValue('festival_colored_yellow');

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.keyboard.press('Control+z');
  await expect(extension).toHaveValue('30');
});

test('a slider changes the sheet while someone drags it, in one step', async ({ editor, page }) => {
  await openStrips(editor, 'festival_colored');
  const dialog = await openTemplate(editor, 'Yellow');
  const lines = preview(dialog).locator('[data-cut="outline"]');
  const before = await lines.getAttribute('d');
  const slider = dialog.getByRole('slider', { name: 'Scale' });
  const { x, y } = await middleOf(slider);
  const start = await sheetCorner(dialog, 'start');
  await editor.drag(
    { x, y },
    { x: x + 60, y },
    { meanwhile: async () => expect.poll(() => lines.getAttribute('d')).not.toBe(before) },
  );
  await expect(numberFor(dialog, 'Longest strip')).not.toHaveText('378.5 mm');
  expect(await sheetCorner(dialog, 'start')).toEqual(start);
  await page.keyboard.press('Escape');
  await editor.button('Undo').click();
  await expect(editor.button('Undo')).toBeDisabled();
});

test('a common sheet can be picked and turned', async ({ editor }) => {
  await openStrips(editor, 'festival_colored');
  const dialog = await openTemplate(editor, 'Red');
  const sheet = dialog.getByRole('combobox', { name: 'Sheet' });
  const size = async () => [
    await field(dialog, 'Width of the sheet').inputValue(),
    await field(dialog, 'Height of the sheet').inputValue(),
  ];
  await expect(sheet).toHaveValue('Laser cutter, 32 × 18 in');
  await sheet.selectOption('A4');
  await expect.poll(size).toEqual(['297', '210']);
  await dialog.getByRole('button', { name: 'Turn the sheet' }).click();
  await expect.poll(size).toEqual(['210', '297']);
  await expect(sheet).toHaveValue('A4');
  await sheet.selectOption('Cutting mat, 24 × 12 in');
  await expect.poll(size).toEqual(['304.8', '609.6']);
  await enter(dialog, 'Width of the sheet', '300');
  await expect(sheet.locator('option:checked')).toHaveText('Other size');
  const file = readTemplate((await download(dialog)).text);
  expect([file.width, file.height]).toEqual([300, 609.6]);
});

test('the preview pans and zooms without moving the canvas behind it', async ({ editor, page }) => {
  await openStrips(editor, 'festival_colored');
  const canvasZoom = await editor.zoom();
  const dialog = await openTemplate(editor, 'Yellow');
  const area = defined(await preview(dialog).boundingBox(), 'preview');
  const [start, end] = [await sheetCorner(dialog, 'start'), await sheetCorner(dialog, 'end')];
  expect(start.x).toBeGreaterThan(area.x);
  expect(start.y).toBeGreaterThan(area.y);
  expect(end.x).toBeLessThan(area.x + area.width);
  expect(end.y).toBeLessThan(area.y + area.height);
  // The first numbers are those of the ruler at the top.
  const zero = dialog.locator('svg text').first();
  const next = dialog.locator('svg text').nth(1);
  await expect(zero).toHaveText('0');
  await expect(next).toHaveText('100');

  // What is under the mouse stays there. Browsers only know whole px, so the corner is a little beside it, and by more after zooming.
  const mouse = { x: Math.round(start.x), y: Math.round(start.y) };
  await page.mouse.move(mouse.x, mouse.y);
  await page.mouse.wheel(0, -500);
  await expect(next).toHaveText('50');
  const [left, right] = [await sheetCorner(dialog, 'start'), await sheetCorner(dialog, 'end')];
  const factor = (right.x - left.x) / (end.x - start.x);
  expect(factor).toBeGreaterThan(1.5);
  const wanted = {
    x: mouse.x + (start.x - mouse.x) * factor,
    y: mouse.y + (start.y - mouse.y) * factor,
  };
  expect(far(left, wanted)).toBeLessThan(0.5);

  const from = await middleOf(preview(dialog));
  const zoomed = await sheetCorner(dialog, 'start');
  const moved = { x: zoomed.x + 40, y: zoomed.y + 30 };
  const zeroBefore = defined(await zero.boundingBox(), 'number').x;
  await editor.drag(
    from,
    { x: from.x + 40, y: from.y + 30 },
    {
      // The ruler moves along right away.
      meanwhile: async () =>
        expect
          .poll(async () => defined(await zero.boundingBox(), 'number').x - zeroBefore)
          .toBeCloseTo(40, 0),
    },
  );
  expect(far(await sheetCorner(dialog, 'start'), moved)).toBeLessThan(1);

  // Settings don't change the view, and the button brings back all of the sheet.
  await enter(dialog, 'Scale', '2');
  await dialog.getByRole('combobox', { name: 'Sheet' }).selectOption('A3');
  expect(far(await sheetCorner(dialog, 'start'), moved)).toBeLessThan(1);
  await dialog.getByRole('button', { name: 'Zoom to fit' }).click();
  await expect.poll(async () => (await sheetCorner(dialog, 'end')).y).toBeLessThan(area.y + area.height);
  expect((await sheetCorner(dialog, 'end')).y - (await sheetCorner(dialog, 'start')).y).toBeGreaterThan(
    0.5 * area.height,
  );

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  expect(await editor.zoom()).toBe(canvasZoom);
  // The buttons of the canvas are for the canvas again.
  await editor.button('Zoom in').click();
  await expect.poll(() => editor.zoom()).toBeGreaterThan(canvasZoom);
});

test('the buttons and the keyboard move the preview too', async ({ editor, page }) => {
  await openStrips(editor, 'festival_colored');
  const dialog = await openTemplate(editor, 'Yellow');
  const width = async () => (await sheetCorner(dialog, 'end')).x - (await sheetCorner(dialog, 'start')).x;
  const fitted = await width();
  await dialog.getByRole('button', { name: 'Zoom in' }).click();
  await expect.poll(width).toBeCloseTo(fitted * 1.4, 0);
  await dialog.getByRole('button', { name: 'Zoom out' }).click();
  await expect.poll(width).toBeCloseTo(fitted, 0);
  await preview(dialog).focus();
  const { x, y } = await sheetCorner(dialog, 'start');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowDown');
  await expect
    .poll(async () => far(await sheetCorner(dialog, 'start'), { x: x - 80, y: y - 80 }))
    .toBeLessThan(1);
  await page.keyboard.press('+');
  await expect.poll(width).toBeCloseTo(fitted * 1.4, 0);
  await page.keyboard.press('0');
  await expect.poll(async () => far(await sheetCorner(dialog, 'start'), { x, y })).toBeLessThan(1);
});

test('a drag that ends beside the dialog doesn’t close it', async ({ editor }) => {
  await openStrips(editor, 'festival_colored');
  const dialog = await openTemplate(editor, 'Yellow');
  const start = await sheetCorner(dialog, 'start');
  await editor.drag(await middleOf(preview(dialog)), { x: 60, y: 300 });
  await expect.poll(async () => (await sheetCorner(dialog, 'start')).x).toBeLessThan(start.x - 100);
  await expect(dialog).toBeVisible();
});

test('it says what doesn’t fit, shows it, and saves it all the same', async ({ editor }) => {
  await openStrips(editor, 'strata');
  const dialog = await openTemplate(editor, 'Not painted');
  await expect(dialog).toHaveAccessibleDescription(
    /4 strips are loops\. They repeat their first part as a tab/,
  );
  await expect(dialog.getByText('1 of 64 strips is too long for the sheet: 2985.1 mm.')).toBeVisible();
  await expect(dialog.getByText('10 of 64 strips don’t fit below the others.')).toBeVisible();
  const marks = preview(dialog).locator('[data-mark="off"]');
  // The first strip and the last ten.
  expect((await marks.getAttribute('d'))?.match(/M/g)).toHaveLength(11);
  const area = defined(await preview(dialog).boundingBox(), 'preview');
  const marked = defined(await marks.boundingBox(), 'marks');
  expect(marked.x + marked.width).toBeLessThan(area.x + area.width);
  expect(marked.y + marked.height).toBeLessThan(area.y + area.height);

  await enter(dialog, 'Space between strips', '0');
  await expect(dialog.getByText('don’t fit below the others')).toBeHidden();
  expect((await marks.getAttribute('d'))?.match(/M/g)).toHaveLength(1);
  await enter(dialog, 'Height of the sheet', '10');
  await enter(dialog, 'Width of the sheet', '10');
  await expect(dialog.getByText('None of the 64 strips fits on the sheet.')).toBeVisible();
  const file = readTemplate((await download(dialog)).text);
  expect(linesOf(file, 'outlines')).toHaveLength(64);
  // Without space, the lines between strips are there once: 65 instead of 128, and two at the ends of each strip.
  expect(linesOf(file, 'outlines').flat()).toHaveLength(65 + 2 * 64);
});

test('without an extension, it warns of slits at the ends of the paper and marks them', async ({
  editor,
}) => {
  const text = await editor.page.request
    .get('slfm_files/gallery/festival_colored.slfm')
    .then((response) => response.text());
  const file = JSON.parse(text);
  file.stripViewParams = { ...file.stripViewParams, extension: 0 };
  await editor.page.route('**/slfm_files/gallery/no_extension.slfm', (route) =>
    route.fulfill({ body: JSON.stringify(file) }),
  );
  await openStrips(editor, 'no_extension');
  const dialog = await openTemplate(editor, 'Yellow');
  await expect(dialog.getByText('The extension is 0, so the last slits are at the very ends')).toBeVisible();
  // Two for each strip.
  const marks = await preview(dialog).locator('[data-mark="open"]').getAttribute('d');
  expect(marks?.match(/M/g)).toHaveLength(32);
});

test('it warns of strips that fall apart, because three cross at one point', async ({ editor }) => {
  const { designs } = recordedScenario<{
    readonly designs: readonly { readonly name: string; readonly input: string }[];
  }>('over-under');
  const { input } = defined(
    designs.find(({ name }) => name === 'threeThroughOnePoint'),
    'design',
  );
  await editor.openText(input);
  await switchTo(editor.page, 'Strips');
  const dialog = await openTemplate(editor, 'Not painted');
  await expect(dialog.getByText('3 of 3 strips would fall apart')).toBeVisible();
  await expect(dialog.getByText('All 3 strips fit')).toBeHidden();
  // Two slits in the middle of each strip.
  const marks = preview(dialog).locator('[data-mark="through"]');
  expect((await marks.getAttribute('d'))?.match(/M/g)).toHaveLength(6);
  const [mark, sheet] = [await middleOf(marks), await sheetCorner(dialog, 'start')];
  const { x, width } = defined(await preview(dialog).locator('[data-cut="outline"]').boundingBox(), 'strips');
  expect(mark.x).toBeCloseTo(x + width / 2, 0);
  expect(mark.x).toBeGreaterThan(sheet.x);
});

for (const [name, width, height] of [
  ['a phone', 390, 844],
  ['a small phone lying on its side', 740, 360],
  ['a tablet', 768, 1024],
] as const) {
  test(`everything can be reached on ${name}`, async ({ editor, page }) => {
    await page.setViewportSize({ width, height });
    await openStrips(editor, 'strata');
    const dialog = await openTemplate(editor, 'Not painted');
    await expect(dialog).toBeInViewport({ ratio: 0.99 });
    for (const field of [
      'Scale',
      'Strip height',
      'Space between strips',
      'Height of the sheet',
      'File name',
    ]) {
      const input = dialog.getByRole('textbox', { name: field, exact: true });
      await input.click();
      await expect(input).toBeFocused();
    }
    const isWide = await dialog.evaluate((element) =>
      [...element.querySelectorAll('*')].some(
        (part) => part.scrollWidth > part.clientWidth && getComputedStyle(part).overflowX === 'auto',
      ),
    );
    expect(isWide).toBe(false);
    if (height > 640) await expect(preview(dialog)).toBeInViewport({ ratio: 0.99 });
    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(dialog).toBeHidden();
  });
}

test.describe('with fingers', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Only Chromium has fingers for tests');
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('two zoom the preview and one moves it', async ({ editor }) => {
    await openStrips(editor, 'festival_colored');
    const dialog = await openTemplate(editor, 'Yellow');
    const width = async () => (await sheetCorner(dialog, 'end')).x - (await sheetCorner(dialog, 'start')).x;
    const { x, y } = await middleOf(preview(dialog));
    const fitted = await width();
    await editor.touch([
      { from: { x: x - 20, y }, to: { x: x - 60, y } },
      { from: { x: x + 20, y }, to: { x: x + 60, y } },
    ]);
    await expect.poll(width).toBeGreaterThan(2 * fitted);
    const start = await sheetCorner(dialog, 'start');
    await editor.touch([{ from: { x, y }, to: { x: x + 50, y: y + 30 } }]);
    await expect
      .poll(async () => far(await sheetCorner(dialog, 'start'), { x: start.x + 50, y: start.y + 30 }))
      .toBeLessThan(2);
    for (const button of await dialog.getByRole('button').all()) {
      expect((await button.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    }
  });
});
