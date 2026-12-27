import { corpusText } from '../support/recordings.ts';
import type { Place } from './support/editorPage.ts';
import { MotifPanel } from './support/motifPanel.ts';
import { expect, test } from './support/test.ts';

/** Places of tiles in the palette of girih_ii. */
const [DECAGON, PENTAGON, RHOMB] = [0, 1, 2];

const middleOf = async (locator: {
  boundingBox: () => Promise<{ x: number; y: number; width: number; height: number } | null>;
}): Promise<Place> => {
  const box = await locator.boundingBox();
  if (!box) throw new Error('It isn’t on the screen');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

test.describe('while a motif is edited', () => {
  test('the canvas and the palette follow the slider, and Apply is one step', async ({ editor }) => {
    await editor.open('girih_ii');
    const panel = new MotifPanel(editor);
    const inPalette = editor.palette.locator('li').nth(DECAGON).locator('path').nth(1);
    const before = [await panel.strands(DECAGON), await inPalette.getAttribute('d')];
    await panel.open(DECAGON);
    expect(await panel.strands(DECAGON)).toEqual(before[0]);

    // Tiles refer to the strands of their definition, so only those are drawn again.
    const changes = await editor.canvas
      .locator('[data-group]')
      .first()
      .evaluateHandle((group) => {
        const records: MutationRecord[] = [];
        const observer = new MutationObserver((more) => records.push(...more));
        observer.observe(group, { attributes: true, childList: true, subtree: true });
        return records;
      });
    const thumb = await middleOf(panel.slider('Angle'));
    await editor.drag(
      thumb,
      { x: thumb.x + 60, y: thumb.y },
      {
        meanwhile: async () => {
          await expect.poll(() => panel.strands(DECAGON)).not.toEqual(before[0]);
          await expect(inPalette).not.toHaveAttribute('d', String(before[1]));
        },
      },
    );
    await expect(panel.field('Angle')).not.toHaveValue('55');
    expect(await changes.evaluate((records) => records.length)).toBe(0);
    await panel.drawn();
    const changed = await panel.strands(DECAGON);
    await panel.apply.click();
    await expect(panel.region).toBeHidden();
    expect(await panel.strands(DECAGON)).toEqual(changed);
    await editor.button('Undo').click();
    expect(await panel.strands(DECAGON)).toEqual(before[0]);
    await expect(editor.button('Undo')).toBeDisabled();
  });

  test('dragging a slider is one step, however long the hand rests', async ({ editor, page }) => {
    await page.clock.install();
    await editor.open('girih_ii');
    const panel = new MotifPanel(editor);
    await panel.open(DECAGON);
    const thumb = await middleOf(panel.slider('Angle'));
    await editor.drag(
      thumb,
      { x: thumb.x + 30, y: thumb.y },
      {
        meanwhile: async () => {
          await expect(panel.field('Angle')).not.toHaveValue('55');
          const value = await panel.field('Angle').inputValue();
          await page.clock.fastForward(5000);
          await page.mouse.move(thumb.x + 60, thumb.y);
          await expect(panel.field('Angle')).not.toHaveValue(value);
        },
      },
    );
    await editor.button('Undo').click();
    await expect(panel.field('Angle')).toHaveValue('55');
    await expect(editor.button('Undo')).toBeDisabled();
  });

  test('Cancel goes back without a word, and Escape offers to bring the changes back', async ({
    editor,
    page,
  }) => {
    await editor.open('girih_ii');
    const panel = new MotifPanel(editor);
    const before = await panel.strands(DECAGON);
    await panel.open(DECAGON);
    await panel.type('Angle', 70);
    await expect.poll(() => panel.strands(DECAGON)).not.toEqual(before);
    await panel.cancel.click();
    await expect.poll(() => panel.strands(DECAGON)).toEqual(before);
    await expect(editor.notice).toBeHidden();

    await panel.open(DECAGON);
    await panel.type('Angle', 70);
    await page.keyboard.press('Escape');
    await expect(panel.region).toBeHidden();
    await expect(editor.pencil(DECAGON)).toBeFocused();
    await expect.poll(() => panel.strands(DECAGON)).toEqual(before);
    await expect(editor.notice).toContainText('The new motif of the decagon wasn’t applied.');
    await editor.button('Bring it back').click();
    await expect(panel.field('Angle')).toHaveValue('70');
    await expect.poll(() => panel.strands(DECAGON)).not.toEqual(before);
  });

  test('tiles can still be moved, and undo goes back in the order in which things were done', async ({
    editor,
  }) => {
    await editor.open('girih_ii');
    const panel = new MotifPanel(editor);
    await panel.open(DECAGON);
    const before = await editor.tile(0);
    await panel.type('Angle', 70);
    const { middle } = before;
    await editor.drag(middle, { x: middle.x - 60, y: middle.y });
    await expect(panel.field('Angle')).toHaveValue('70');
    await panel.type('Depth', 3);
    const isMoved = async () => Math.round((await editor.tile(0)).middle.x - middle.x);
    expect(await isMoved()).toBe(-60);

    const undo = editor.button('Undo');
    await undo.click();
    await expect(panel.field('Depth')).toHaveValue('2');
    expect(await isMoved()).toBe(-60);
    await undo.click();
    await expect.poll(isMoved).toBe(0);
    await expect(panel.field('Angle')).toHaveValue('70');
    await undo.click();
    await expect(panel.field('Angle')).toHaveValue('55');
    await expect(undo).toBeDisabled();
    for (let i = 0; i < 3; i++) await editor.button('Redo').click();
    await expect(panel.field('Depth')).toHaveValue('3');
    await expect.poll(isMoved).toBe(-60);
  });

  test('undoing everything and redoing it brings back a new tile and what was done to it', async ({
    editor,
    page,
  }) => {
    await editor.open();
    await editor.palette.getByRole('button', { name: 'Add tile' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Add tile' }).click();
    const panel = new MotifPanel(editor);
    await panel.open(0);
    await panel.motif('Rosette').click();
    await panel.type('Angle', 31);
    const [undo, redo] = [editor.button('Undo'), editor.button('Redo')];
    for (let step = 0; step < 3; step++) await undo.click();
    await expect(undo).toBeDisabled();
    await expect(editor.palette).toContainText('No tiles yet.');
    await expect(panel.region).toBeHidden();
    for (let step = 0; step < 3; step++) await redo.click();
    await expect(redo).toBeDisabled();
    await expect(panel.motif('Rosette')).toBeChecked();
    await expect(panel.field('Angle')).toHaveValue('31');
  });

  test('opening another tile applies the changes and says so', async ({ editor }) => {
    await editor.open('girih_ii');
    const panel = new MotifPanel(editor);
    await panel.open(DECAGON);
    await panel.type('Angle', 70);
    const changed = await panel.strands(DECAGON);
    await panel.open(PENTAGON);
    await expect(panel.region).toHaveAccessibleName('Pentagon');
    await expect(editor.notice).toContainText('The new motif of the decagon was applied.');
    await panel.cancel.click();
    await expect(editor.pencil(PENTAGON)).toBeFocused();
    expect(await panel.strands(DECAGON)).toEqual(changed);
  });

  test('changes that aren’t applied count as not saved, and saving applies them', async ({
    editor,
    page,
  }) => {
    await editor.open('girih_ii');
    const panel = new MotifPanel(editor);
    await panel.open(DECAGON);
    const isUnsaved = /Not saved|Saved in this browser/;
    await expect(page.getByRole('banner')).not.toContainText(isUnsaved);
    await panel.type('Angle', 70);
    await expect(page.getByRole('banner')).toContainText(isUnsaved);
    const download = page.waitForEvent('download');
    await editor.button('Save').click();
    const file = await (await download).createReadStream();
    let text = '';
    for await (const chunk of file) text += chunk;
    expect(JSON.parse(text).palette[DECAGON].motif).toMatchObject({ kind: 'star', angle: 70 });
    await expect(page.getByRole('banner')).not.toContainText(isUnsaved);
    await expect(panel.field('Angle')).toHaveValue('70');
  });
});

test.describe('the choice of motifs', () => {
  test('pointing at one shows it on the canvas, and a click keeps it', async ({ editor, page }) => {
    await editor.open('girih_ii');
    const panel = new MotifPanel(editor);
    const before = await panel.strands(DECAGON);
    await panel.open(DECAGON);
    await panel.motif('Rosette').hover();
    await expect.poll(() => panel.strands(DECAGON)).not.toEqual(before);
    const rosette = await panel.strands(DECAGON);
    await expect(panel.motif('Star')).toBeChecked();
    await expect(panel.field('Angle')).toHaveValue('55');
    await panel.field('Angle').hover();
    await expect.poll(() => panel.strands(DECAGON)).toEqual(before);

    await panel.motif('Rosette').click();
    await panel.field('Angle').hover();
    await expect(panel.motif('Rosette')).toBeChecked();
    await expect(panel.field('Angle')).toHaveValue('18');
    await expect.poll(() => panel.strands(DECAGON)).toEqual(rosette);
    await expect(editor.button('Undo')).toBeEnabled();
    await page.keyboard.press('Control+z');
    await expect(panel.motif('Star')).toBeChecked();
  });

  test('arrow keys go through them, and Enter keeps one', async ({ editor, page }) => {
    await editor.open('girih_ii');
    const panel = new MotifPanel(editor);
    const before = await panel.strands(DECAGON);
    await panel.open(DECAGON);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(panel.motif('Star')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(panel.motif('Hankin rays')).toBeFocused();
    await expect(panel.motif('Star')).toBeChecked();
    await expect.poll(() => panel.strands(DECAGON)).not.toEqual(before);
    await page.keyboard.press('ArrowDown');
    await expect(panel.motif('Hankin rays')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(panel.motif('Hankin rays')).toBeChecked();
    await page.keyboard.press('Tab');
    await expect(panel.field('Angle')).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Tab');
    await expect.poll(() => panel.drawing.locator('[data-strands=plain]').getAttribute('d')).toBeTruthy();
    await expect(panel.motif('Hankin rays')).toBeChecked();
  });

  test('the last values come back with a motif', async ({ editor }) => {
    await editor.open('girih_ii');
    const panel = new MotifPanel(editor);
    await panel.open(DECAGON);
    await panel.type('Angle', 71.5);
    await panel.motif('Hankin rays').click();
    await panel.type('Offset', 0.1);
    await panel.motif('Star').click();
    await expect(panel.field('Angle')).toHaveValue('71.5');
    await panel.motif('Hankin rays').click();
    await expect(panel.field('Offset')).toHaveValue('0.1');
  });

  test('Star and the rosettes are only for regular tiles', async ({ editor }) => {
    await editor.open('girih_ii');
    const panel = new MotifPanel(editor);
    await panel.open(DECAGON);
    const names = () => panel.region.getByRole('radio').allTextContents();
    expect(await names()).toEqual([
      'Star',
      'Rosette',
      'Extended rosette',
      'Hankin rays',
      'Inferred',
      'Custom',
      'No motif',
    ]);
    await panel.open(RHOMB);
    expect(await names()).toEqual(['Hankin rays', 'Inferred', 'Custom', 'No motif']);
  });

  test('a tile without a motif starts with one that suits it, and a tile can lose its motif', async ({
    editor,
  }) => {
    await editor.open('strata');
    const panel = new MotifPanel(editor);
    const [HEXAGON, BLANK] = [1, 3];
    expect(await panel.strands(BLANK)).toEqual([]);
    await panel.open(BLANK);
    await expect(panel.motif('Hankin rays')).toBeChecked();
    await expect.poll(async () => (await panel.strands(BLANK)).length).toBeGreaterThan(0);
    await panel.cancel.click();
    await expect.poll(() => panel.strands(BLANK)).toEqual([]);

    await panel.open(HEXAGON);
    await panel.motif('No motif').click();
    await panel.apply.click();
    expect(await panel.strands(HEXAGON)).toEqual([]);
    await expect(editor.palette.getByRole('button', { name: 'Hexagon, No motif' })).toBeVisible();
  });
});

test.describe('typed numbers', () => {
  test('a comma before the decimals is as good as a point', async ({ editor }) => {
    await editor.open('girih_ii');
    const panel = new MotifPanel(editor);
    await panel.open(DECAGON);
    await panel.field('Angle').selectText();
    await panel.field('Angle').pressSequentially('45,55');
    await expect(panel.field('Angle')).toHaveValue('45,55');
    await panel.field('Angle').press('Enter');
    // In steps of 0.1.
    await expect(panel.field('Angle')).toHaveValue(/^45\.[56]$/);
    await panel.type('Angle', '60,5°');
    await expect(panel.field('Angle')).toHaveValue('60.5');
  });

  test('what isn’t a number stays there with an explanation, and isn’t lost by applying', async ({
    editor,
  }) => {
    await editor.open('girih_ii');
    const panel = new MotifPanel(editor);
    await panel.open(DECAGON);
    for (const text of ['45,555', 'abc', '1.2.3']) {
      await panel.field('Angle').fill(text);
      await expect(panel.field('Angle')).toHaveAttribute('aria-invalid', 'true');
      await expect(panel.region).toContainText('Type a number like 0.5 or 12.');
    }
    await panel.field('Depth').focus();
    await expect(panel.field('Angle')).toHaveValue('1.2.3');
    await panel.apply.click();
    await expect(panel.field('Angle')).toBeFocused();
    await panel.type('Angle', 62);
    await expect(panel.region).not.toContainText('Type a number');
    await panel.apply.click();
    await expect(panel.region).toBeHidden();
  });

  test('a value from outside the range stays until someone changes it', async ({ editor, page }) => {
    const file = JSON.parse(corpusText('gallery/girih_ii'));
    file.palette[0].patternParams = { index: 0, param1: 95.12345, param2: 2 };
    await editor.openText(JSON.stringify(file));
    const panel = new MotifPanel(editor);
    const before = await panel.strands(DECAGON);
    await panel.open(DECAGON);
    await expect(panel.field('Angle')).toHaveValue('95.1235');
    await panel.field('Angle').focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    expect(await panel.strands(DECAGON)).toEqual(before);
    await expect(editor.button('Undo')).toBeDisabled();
    await panel.type('Depth', 3);
    await expect(panel.field('Angle')).toHaveValue('95.1235');
    await panel.field('Angle').press('ArrowDown');
    await expect(panel.field('Angle')).toHaveValue('90');
  });
});
