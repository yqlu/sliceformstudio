import { saveDesign } from '../../src/core/file/saveDesign.ts';
import { toRadians } from '../../src/core/geometry/numeric.ts';
import { centered, walkPolygon } from '../../src/core/model/shape.ts';
import { recognizeDesign } from '../../src/core/recognize/design.ts';
import { corpusText } from '../support/recordings.ts';
import { kitesAndDarts, outwards, TilingBuilder } from '../support/tilings.ts';
import { expect, test } from './support/test.ts';

/** Kites and darts, as the app opens them after someone built them in the legacy app and typed 1.62 for φ. */
function typedTiling(): string {
  const outline = (lengths: readonly number[], angles: readonly number[]) => ({
    kind: 'measured' as const,
    vertices: centered(walkPolygon(lengths, angles.map(toRadians)).slice(0, -1)),
  });
  const tiling = kitesAndDarts(150);
  const built = new TilingBuilder(tiling, [
    outline([1.62, 1, 1, 1.62], [72, 72, 144, 72]),
    outline([1, 1.62, 1.62, 1], [216, 36, 72, 36]),
  ]);
  built.addPiece([...tiling.tiles.keys()], outwards);
  return saveDesign(recognizeDesign(built.design).design);
}

test('edges that lie on each other but aren’t joined can be joined, in one step', async ({
  editor,
  page,
}) => {
  await editor.openText(typedTiling());
  await expect(editor.notice).toContainText('2 pairs of edges lie on each other');
  await expect(editor.button('Undo')).toBeDisabled();
  await editor.notice.getByRole('button', { name: 'Join them' }).click();
  await expect(editor.notice).toBeEmpty();
  await expect(editor.button('Undo')).toBeEnabled();
  await page.keyboard.press('Control+z');
  // It is said once, and not again after undoing it.
  await expect(editor.button('Undo')).toBeDisabled();
  await expect(editor.notice).toBeEmpty();
});

for (const name of ['old/irregular_v02', 'old/cylinder_v02', 'starter/altair']) {
  test(`nothing is offered for ${name}`, async ({ editor }) => {
    await editor.openText(corpusText(name));
    await editor.button('Add tile').click();
    await expect(editor.page.getByRole('dialog')).toBeVisible();
    await expect(editor.notice).toHaveCount(0);
  });
}
