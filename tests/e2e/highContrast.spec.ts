import type { Locator } from '@playwright/test';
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
  await expectToStandOut(radio('Mirrored, rays extended'), radio('Not mirrored'));
  await expect(radio('Mirrored, rays extended').locator('span')).toHaveCSS('border-top-width', '3px');
  await expectToStandOut(editor.button('Pattern 1 12 strands'), editor.button('Pattern 2 12 strands'));
  // The slider is in its knob, and that is in the track.
  const track = panel.slider('Control points').locator('xpath=../..');
  await expect(track).toHaveCSS('border-top-width', '1px');

  await expect(editor.button('Undo')).toBeDisabled();
  expect((await styleOf(editor.button('Undo'))).color).not.toBe((await styleOf(editor.button('Save'))).color);

  await panel.cancel.click();
  await editor.palette.getByRole('button', { name: 'Add tile' }).click();
  const tab = (name: string) => page.getByRole('tab', { name });
  await expectToStandOut(tab('Regular polygon'), tab('Sides and angles'));
});
