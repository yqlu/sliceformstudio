import { corpusText, recordedScenario } from '../support/recordings.ts';
import { MotifPanel } from './support/motifPanel.ts';
import { expect, test } from './support/test.ts';

test('a strand that leaves the tile is red and keeps Apply from working, until it is back inside', async ({
  editor,
}) => {
  await editor.open('girih_ii');
  const panel = new MotifPanel(editor);
  await panel.open(0);
  await panel.motif('Custom').click();
  await panel.region.getByRole('radio', { name: 'Not mirrored' }).click();
  await expect(panel.apply).toBeEnabled();
  await panel.nudge('Control point 1', [0, 90]);
  const outside = panel.drawing.locator('[data-strands=outside]');
  await expect(outside).toHaveAttribute('d', /^M/);
  await expect(outside).toHaveCSS('stroke', 'rgb(179, 38, 30)');
  await expect(panel.apply).toBeDisabled();
  await expect(panel.region).toContainText(
    'The red strands leave the tile. Move their control points inwards',
  );
  await panel.nudge('Control point 1', [0, -40]);
  await expect(panel.apply).toBeEnabled();
  await expect(panel.region).not.toContainText('red strands');
  await expect(outside).toHaveAttribute('d', '');
});

test('opening another tile doesn’t lose a motif that can’t be applied', async ({ editor }) => {
  await editor.open('girih_ii');
  const panel = new MotifPanel(editor);
  await panel.open(0);
  await panel.motif('Custom').click();
  await panel.region.getByRole('radio', { name: 'Not mirrored' }).click();
  await panel.nudge('Control point 1', [0, 90]);
  await expect(panel.apply).toBeDisabled();
  await panel.open(1);
  await expect(editor.notice).toContainText('wasn’t applied, because some of its strands leave the tile');
  await editor.button('Bring it back').click();
  await expect(panel.region).toHaveAccessibleName('Decagon');
  await expect(panel.motif('Custom')).toBeChecked();
  await expect(panel.apply).toBeDisabled();
});

test('a motif that draws nothing says why, and which angle works', async ({ editor }) => {
  await editor.open('girih_ii');
  const panel = new MotifPanel(editor);
  await panel.open(2);
  await panel.type('Angle', 90);
  await expect(panel.region).toContainText('some strands never meet another one, so the tile stays empty');
  const [, angle = ''] = /angle that works is ([\d.]+)°/.exec((await panel.region.textContent()) ?? '') ?? [];
  await expect.poll(() => panel.strands(2)).toEqual([]);
  await panel.type('Angle', angle);
  await expect.poll(async () => (await panel.strands(2)).length).toBeGreaterThan(0);
  await expect(panel.region).not.toContainText('stays empty');
});

test('a depth that the angle doesn’t allow is pointed out', async ({ editor }) => {
  await editor.open('girih_ii');
  const panel = new MotifPanel(editor);
  await panel.open(0);
  await panel.type('Depth', 4);
  await expect(panel.region).toContainText('At this angle, the strands span 3 at most');
  await panel.type('Angle', 80);
  await expect(panel.region).toContainText('How many edges further each strand ends');
});

test.describe('an inferred motif', () => {
  const { journalFigure6: figure } = recordedScenario<{
    readonly journalFigure6: { readonly input: string };
  }>('infer');

  test('is offered with its switch, and says which copies stay empty', async ({ editor, page }) => {
    await editor.openText(figure.input);
    const panel = new MotifPanel(editor);
    const [SQUARE, OCTAGON] = [0, 1];
    await panel.open(SQUARE);
    await expect(panel.motif('Star')).toBeVisible();
    await expect(panel.motif('Inferred')).toBeHidden();
    await editor.button('More options').click();
    await page.getByRole('menuitemcheckbox', { name: 'Offer inferred motifs' }).click();
    await page.keyboard.press('Escape');

    const squares = async () => (await editor.strandPaths()).filter(({ sides }) => sides === 4);
    const drawn = async () => (await squares()).map(({ path }) => path).join(' ');
    const filled = async () => (await squares()).filter(({ path }) => path).length;
    const before = await drawn();
    await panel.motif('Inferred').hover();
    await expect.poll(drawn).not.toBe(before);
    const [inferred, copies] = [await drawn(), await filled()];
    expect(copies).toBeGreaterThan(8);
    await panel.region.getByRole('heading').hover();
    await expect.poll(drawn).toBe(before);

    await panel.motif('Inferred').click();
    await expect(panel.region).toContainText('Each copy on the canvas continues the strands');
    await expect(panel.region).not.toContainText('empty');
    await expect(panel.drawing.locator('[data-strands=plain]')).toHaveAttribute('d', /^M/);
    await panel.apply.click();
    await expect.poll(drawn).toBe(inferred);
    await editor.button('Undo').click();
    await expect.poll(drawn).toBe(before);
    await expect(editor.button('Undo')).toBeDisabled();
    await editor.button('Redo').click();

    // Without one of the two stars, some squares have too few strands around them, and it shows at once.
    await panel.open(OCTAGON);
    await panel.motif('No motif').click();
    await expect.poll(filled).toBeLessThan(copies);
    await panel.apply.click();
    await panel.open(SQUARE);
    await expect(panel.region).toContainText(/\d+ of \d+ copies stay empty, because the strands around them/);
    // There is nothing to infer again.
    await expect(panel.apply).toBeEnabled();
    await expect(panel.region.getByRole('button', { name: 'Infer again' })).toHaveCount(0);
  });

  test('keeps the strands of a saved design when its panel is closed or left', async ({ editor }) => {
    await editor.openText(corpusText('old/5star_infer_v02'));
    const before = await editor.strandPaths();
    const panel = new MotifPanel(editor);
    await panel.open(1);
    await expect(panel.motif('Inferred')).toHaveAttribute('aria-checked', 'true');
    await panel.region.getByRole('button', { name: 'Close' }).click();
    await expect(panel.region).toBeHidden();
    expect(await editor.strandPaths()).toEqual(before);
    await expect(editor.button('Undo')).toBeDisabled();
  });
});
