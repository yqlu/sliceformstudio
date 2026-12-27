import type { Locator, Page } from '@playwright/test';
import { openSaved } from '../support/savedFile.ts';
import type { EditorPage } from './support/editorPage.ts';
import { downloadBy } from './support/files.ts';
import { expect, TOOL_CRASH, test } from './support/test.ts';

/** The dialog for a new tile, ready for typing one. */
async function typing(editor: EditorPage, page: Page) {
  await editor.palette.getByRole('button', { name: 'Add tile' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add tile' });
  await dialog.getByRole('tab', { name: 'Sides and angles' }).click();
  return {
    dialog,
    lengths: dialog.getByRole('textbox', { name: 'Side lengths' }),
    angles: dialog.getByRole('textbox', { name: 'Angles' }),
    readLengths: dialog.getByRole('list', { name: 'Side lengths, one by one' }).getByRole('listitem'),
    readAngles: dialog.getByRole('list', { name: 'Angles, one by one' }).getByRole('listitem'),
    /** All numbers in the drawing: lengths first, then angles. */
    labels: () => dialog.locator('figure text').allTextContents(),
    add: dialog.getByRole('button', { name: 'Add tile' }),
  };
}

test('a regular polygon goes to the palette and is selected', async ({ editor, page }) => {
  await editor.open('girih_ii');
  await editor.button('Add tile').click();
  const dialog = page.getByRole('dialog', { name: 'Add tile' });
  await dialog.getByRole('textbox', { name: 'Number of sides' }).fill('12');
  await expect(dialog.getByRole('figure')).toHaveText('Dodecagon');
  await dialog.getByRole('button', { name: 'Add tile' }).click();
  await expect(dialog).toBeHidden();
  const card = editor.palette.getByRole('button', { name: 'Dodecagon, No motif' });
  await expect(card).toHaveAttribute('aria-pressed', 'true');
  await expect(editor.palette.getByRole('listitem')).toHaveCount(6);
  await page.keyboard.press('Control+z');
  await expect(editor.palette.getByRole('listitem')).toHaveCount(5);
});

test('the note in an empty palette is in line with its heading', async ({ editor }) => {
  await editor.open();
  const left = (part: Locator) =>
    part.evaluate((element) => {
      const text = document.createRange();
      text.selectNodeContents(element);
      return text.getBoundingClientRect().left;
    });
  const heading = await left(editor.palette.getByRole('heading', { name: 'Tiles' }));
  expect(await left(editor.palette.getByText('No tiles yet.'))).toBe(heading);
});

for (const [width, height] of [
  [1440, 900],
  [768, 1024],
  [1024, 420],
  [375, 667],
] as const) {
  test(`the tools stay where they are when the first tiles come, at ${width} × ${height}`, async ({
    editor,
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await editor.open();
    const places = () =>
      Promise.all(
        ['Adjust lines', 'Crop'].map((name) => editor.palette.getByRole('button', { name }).boundingBox()),
      );
    const before = await places();
    expect(before).not.toContain(null);
    await editor.button('Octagons and squares').click();
    await expect(editor.palette.getByRole('listitem')).toHaveCount(2);
    expect(await places()).toEqual(before);
  });
}

test('a typed tile appears number by number and is as exact as it was typed', async ({
  editor,
  page,
  browserName,
}) => {
  test.skip(browserName === 'firefox', TOOL_CRASH);
  await editor.open();
  const { dialog, lengths, angles, readLengths, labels } = await typing(editor, page);
  await expect(dialog.getByText('The tile appears here while you type.')).toBeVisible();
  await lengths.pressSequentially('phi, 1');
  await expect(readLengths).toHaveText(['1phi = 1.618', '21']);
  expect(await labels()).toEqual(['1.62', '1', '60°']);
  await lengths.pressSequentially(', 1, phi');
  await angles.pressSequentially('72, 144');
  expect(await labels()).toEqual(['1.62', '1', '1', '72°', '144°']);
  await angles.pressSequentially(', 72, 72');
  expect(await labels()).toEqual(['1.62', '1', '1', '1.62', '72°', '144°', '72°', '72°']);
  await expect(dialog.getByRole('figure')).not.toContainText('To close the outline');
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  await expect(editor.palette.getByRole('button', { name: '4-sided tile, No motif' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const { text } = await downloadBy(page, () => page.keyboard.press('Control+s'));
  expect(openSaved(text).palette[0]?.shape.kind).toBe('exact');
});

test('rounded numbers get an offer, and one click makes them exact', async ({ editor, page }) => {
  await editor.open();
  const { dialog, lengths, angles, add } = await typing(editor, page);
  await lengths.fill('1.62, 1, 1, 1.62');
  await angles.fill('72, 144, 72, 72');
  await expect(dialog.getByRole('figure')).toContainText('To close the outline, side 4 becomes 1.619 long');
  await expect(dialog.getByText('1.62 looks like phi')).toBeVisible();
  await expect(dialog.getByText('Tiles with rounded sizes won’t fit together exactly.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Use phi' }).click();
  await expect(lengths).toHaveValue('phi, 1, 1, phi');
  await expect(lengths).toBeFocused();
  await expect(dialog.getByText('looks like')).toBeHidden();
  await expect(dialog.getByRole('figure')).not.toContainText('To close the outline');

  await lengths.fill('');
  await angles.fill('51.43, 128.57, 51.43, 128.57');
  await expect(dialog.getByText('51.43 looks like 360/7, 128.57 looks like 900/7')).toBeVisible();
  await dialog.getByRole('button', { name: 'Use exact values' }).click();
  await expect(angles).toHaveValue('360/7, 900/7, 360/7, 900/7');
  await add.click();
  const { text } = await downloadBy(page, () => page.keyboard.press('Control+s'));
  expect(openSaved(text).palette[0]?.shape.kind).toBe('exact');
});

test('an offer doesn’t flicker while someone goes on typing', async ({ editor, page }) => {
  await editor.open();
  const { dialog, lengths } = await typing(editor, page);
  await lengths.fill('1.62, 1, 1');
  const offer = dialog.getByText('1.62 looks like phi');
  await expect(offer).toBeVisible();
  await page.evaluate(() => {
    const seen: boolean[] = [];
    Object.assign(window, { seen });
    const look = () => {
      seen.push(document.body.textContent?.includes('1.62 looks like phi') ?? false);
      requestAnimationFrame(look);
    };
    look();
  });
  await lengths.press('End');
  await lengths.pressSequentially(', 1, 1, 1', { delay: 60 });
  const seen: readonly boolean[] = await page.evaluate(() => Reflect.get(window, 'seen'));
  expect(seen.length).toBeGreaterThan(10);
  expect(seen).not.toContain(false);
});

test('a comma as in 1,618 is explained', async ({ editor, page }) => {
  await editor.open();
  const { dialog, lengths, readLengths } = await typing(editor, page);
  await lengths.fill('1,618, 1, 1');
  await expect(readLengths).toHaveText(['11', '2618', '31', '41']);
  await expect(dialog.getByText('“1,618” is read as two numbers. For a decimal, type 1.618.')).toBeVisible();
});

test('mistakes are named at their field, but not while someone types', async ({ editor, page }) => {
  await editor.open();
  const { dialog, lengths, angles, readLengths, add } = await typing(editor, page);
  await lengths.pressSequentially('1, 1, sq', { delay: 30 });
  await expect(lengths).not.toHaveAttribute('aria-invalid', 'true');
  await expect(readLengths).toHaveCount(2);
  await expect(dialog.getByText('“sq” has no meaning here.')).toBeVisible();
  await expect(lengths).toHaveAttribute('aria-invalid', 'true');
  await expect(readLengths).toHaveText(['11', '21', '3sq']);
  // From then on it follows at once, and goes away at once.
  await lengths.pressSequentially('rt');
  await expect(dialog.getByText('The side lengths stop too early.')).toBeVisible();
  await lengths.pressSequentially('(1)');
  await expect(lengths).not.toHaveAttribute('aria-invalid', 'true');

  await lengths.fill('1, 1, 1, 1');
  await angles.fill('90, 90, 400, 90');
  await expect(dialog.getByText('Angle 3 is impossible.')).toBeVisible();
  await expect(angles).toHaveAttribute('aria-invalid', 'true');
  // Adding it leads to the mistake.
  await add.click();
  await expect(angles).toBeFocused();
  expect(await page.evaluate(() => getSelection()?.toString())).toBe('400');
  await page.keyboard.type('90');
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  await expect(editor.palette.getByRole('button', { name: 'Square, No motif' })).toBeVisible();
});

test('adding nothing says what to do', async ({ editor, page }) => {
  await editor.open();
  const { dialog, lengths, add } = await typing(editor, page);
  await add.click();
  await expect(dialog.getByText('Enter side lengths, angles or both.')).toBeVisible();
  await expect(lengths).toBeFocused();
});

test('an example fills the fields, and what was typed survives a look at the other way', async ({
  editor,
  page,
}) => {
  await editor.open();
  const { dialog, lengths, angles } = await typing(editor, page);
  for (const [name, sides] of [
    ['Rhombus', 4],
    ['Bowtie', 6],
    ['Kite', 4],
    ['Arrow', 6],
  ] as const) {
    await dialog.getByRole('button', { name }).click();
    expect((await angles.inputValue()).split(',')).toHaveLength(sides);
    await expect(dialog.locator('figure text')).toHaveCount(2 * sides);
    await expect(dialog.getByText('looks like')).toBeHidden();
  }
  await dialog.getByRole('tab', { name: 'Regular polygon' }).click();
  await expect(dialog.getByRole('slider')).toBeVisible();
  await dialog.getByRole('tab', { name: 'Sides and angles' }).click();
  await expect(lengths).toHaveValue('1, 1, 1, 1, 1, 1');
  await expect(angles).toHaveValue('120, 120, 120, 60, 240, 60');
});

test('what was entered last is there again, to correct it or for a similar tile', async ({
  editor,
  page,
}) => {
  await editor.open();
  const { dialog, lengths, angles, add } = await typing(editor, page);
  await lengths.fill('1.618, 1, 1.618, 1');
  const openAgain = async () => {
    await expect(dialog).toBeHidden();
    await editor.palette.getByRole('button', { name: 'Add tile' }).click();
  };
  for (const close of [
    () => page.mouse.click(5, 5),
    () => page.keyboard.press('Escape'),
    () => dialog.getByRole('button', { name: 'Cancel' }).click(),
  ]) {
    await close();
    await openAgain();
    await expect(lengths).toHaveValue('1.618, 1, 1.618, 1');
    await expect(angles).toHaveValue('');
  }
  await add.click();
  await openAgain();
  await expect(lengths).toHaveValue('1.618, 1, 1.618, 1');

  await dialog.getByRole('tab', { name: 'Regular polygon' }).click();
  await dialog.getByRole('textbox', { name: 'Number of sides' }).fill('5');
  await page.keyboard.press('Escape');
  await openAgain();
  await expect(dialog.getByRole('figure')).toHaveText('Pentagon');
});

test('the dialog stays in its place, whatever is in it', async ({ editor, page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await editor.open();
  await editor.palette.getByRole('button', { name: 'Add tile' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add tile' });
  await expect(dialog).toBeVisible();
  /** Looks at every frame. */
  await dialog.evaluate((element) => {
    const places = new Set<string>();
    Object.assign(window, { places });
    const look = () => {
      const { top, bottom } = element.getBoundingClientRect();
      places.add(`${top} to ${bottom}`);
      requestAnimationFrame(look);
    };
    look();
  });
  for (const name of ['Sides and angles', 'Regular polygon', 'Sides and angles']) {
    await dialog.getByRole('tab', { name }).click();
    await expect(dialog.getByRole('tab', { name })).toHaveAttribute('aria-selected', 'true');
  }
  await dialog.getByRole('textbox', { name: 'Side lengths' }).fill('1.62, 1, 1, 1.62');
  await dialog.getByRole('textbox', { name: 'Angles' }).fill('72, 144, 72, 72');
  await expect(dialog.getByText('1.62 looks like phi')).toBeVisible();
  const places: readonly string[] = await page.evaluate(() => [...Reflect.get(window, 'places')]);
  expect(places).toHaveLength(1);
  await expect(dialog).toBeInViewport({ ratio: 1 });
});
