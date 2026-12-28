import type { Locator } from '@playwright/test';
import { APPEARANCE_KEY } from '../../src/editor/drawing/appearance.ts';
import { corpusText } from '../support/recordings.ts';
import { MotifPanel } from './support/motifPanel.ts';
import { expect, test } from './support/test.ts';

// As in a high contrast mode of Windows, where backgrounds and shadows say nothing.
test.skip(({ browserName }) => browserName !== 'chromium', 'Only Chromium can pretend to be in that mode');
test.use({ forcedColors: 'active' });

const styleOf = (part: Locator) =>
  part.evaluate((element) => {
    const { borderTopWidth, borderTopColor, color } = getComputedStyle(element);
    return { border: `${borderTopWidth} ${borderTopColor}`, color };
  });
async function expectToStandOut(chosen: Locator, other: Locator): Promise<void> {
  const [one, two] = [await styleOf(chosen), await styleOf(other)];
  expect(one.border).toMatch(/^3px/);
  expect(one.border).not.toBe(two.border);
}

test('what is chosen, selected or can’t be used has a border or a color of its own', async ({
  editor,
  page,
}) => {
  await editor.open('kaleidoscope');
  const card = (name: string) => editor.palette.getByRole('button', { name });
  await card('Hexagon, Custom').press('Space');
  await expectToStandOut(card('Hexagon, Custom'), card('Square, Custom'));

  const panel = new MotifPanel(editor);
  await panel.open(3);
  await expectToStandOut(panel.motif('Custom'), panel.motif('Star'));
  const radio = (name: string) => panel.region.getByRole('radio', { name });
  await expectToStandOut(radio('Mirror symmetry by extending rays'), radio('Not mirrored'));
  await expect(radio('Mirror symmetry by extending rays').locator('span')).toHaveCSS(
    'border-top-width',
    '3px',
  );
  await expectToStandOut(editor.button('Pattern 1 12 strands'), editor.button('Pattern 2 12 strands'));
  // The slider is in its knob, and that is in the track.
  const track = panel.slider('Control handles').locator('xpath=../..');
  await expect(track).toHaveCSS('border-top-width', '1px');

  await expect(editor.button('Undo')).toBeDisabled();
  expect((await styleOf(editor.button('Undo'))).color).not.toBe((await styleOf(editor.button('Save'))).color);

  await panel.cancel.click();
  await editor.palette.getByRole('button', { name: 'Add tile' }).click();
  const tab = (name: string) => page.getByRole('tab', { name });
  await expectToStandOut(tab('Regular polygon'), tab('Sides and angles'));
});

for (const [system, chosen, blend] of [
  ['dark', 'light', 'normal'],
  ['light', 'dark', 'multiply'],
] as const) {
  test(`a ${system} system decides how selected inferred tiles look, also if ${chosen} was chosen`, async ({
    editor,
    page,
  }) => {
    await page.emulateMedia({ colorScheme: system });
    await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [
      APPEARANCE_KEY,
      chosen,
    ] as const);
    await editor.openText(corpusText('old/5star_infer_v02'));
    const { middle } = await editor.tile(0);
    await page.mouse.click(middle.x, middle.y);
    // The color and how it is laid over the strands belong together.
    const mark = editor.canvas.locator('.fill-inferred-selected').first();
    await expect(mark).toHaveCSS('mix-blend-mode', blend);
    const alpha = system === 'dark' ? '0.16' : '0.45';
    await expect(mark).toHaveCSS('fill', `rgba(255, 235, 59, ${alpha})`);
  });
}
