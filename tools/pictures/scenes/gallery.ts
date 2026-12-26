import type { EditorPage } from '../../../tests/e2e/support/editorPage.ts';
import { switchTo } from '../../../tests/e2e/support/strips.ts';
import { aroundTiles, type Box, type Scene } from '../scene.ts';

export const SCENES: readonly Scene[] = [
  {
    // Its tiles and next to them its strips. The old picture with the diagrams of this design is lost.
    name: 'gallery/azura',
    open: { gallery: 'azura' },
    window: { width: 1600, height: 760 },
    before: async (editor) => {
      const { page } = editor;
      // Strips are longer than their tiles.
      const box = await aroundTiles(editor, 16);
      const tiles = await drawing(editor, box);
      await switchTo(page, 'Strips');
      await editor.canvas.locator('path[data-strip]').first().waitFor({ state: 'attached' });
      const strips = await drawing(editor, box);
      await page.setContent(
        `<main style="display: flex; position: absolute; top: 0; left: 0">${tiles}${strips}</main>`,
      );
    },
    part: ({ page }) => page.locator('main'),
  },
];

/** A part of the drawing on the canvas, without what lies in front of it. */
async function drawing({ page }: EditorPage, clip: Box): Promise<string> {
  const png = await page.screenshot({ clip, style: '[data-canvas] ~ * { visibility: hidden }' });
  return `<img src="data:image/png;base64,${png.toString('base64')}" width="${clip.width}">`;
}
