import type { Locator, Page } from '@playwright/test';
import type { EditorPage, Place } from './editorPage.ts';

/** The corners of some paths, where the screen has them. */
const cornersOf = (paths: Locator): Promise<readonly Place[]> =>
  paths.evaluateAll((all) =>
    all.flatMap((path) => {
      if (!(path instanceof SVGPathElement)) throw new Error('Not a path');
      const toWindow = path.getScreenCTM() ?? new DOMMatrix();
      return [...(path.getAttribute('d') ?? '').matchAll(/[ML](\S+?) ([^MLZ]+)/g)].map(([, x, y]) => {
        const corner = new DOMPoint(Number(x), Number(y)).matrixTransform(toWindow);
        return { x: corner.x, y: corner.y };
      });
    }),
  );

/** The dashed lines outside of the tool. Empty without a crop. */
export const dashedLine = ({ canvas }: EditorPage) => cornersOf(canvas.locator('[data-crop-line]'));
/** What the tool has as the crop, or the line between the first two points. */
export const cropOutline = ({ canvas }: EditorPage) => cornersOf(canvas.locator('[data-crop-outline]'));
/** The dashed line that shows what a click would make of it. */
export const nextOutline = ({ canvas }: EditorPage) => cornersOf(canvas.locator('[data-crop-next]'));

type DotLook = 'corner' | 'next' | 'remove' | 'held';
/** The middle of each dot of the tool that looks like this. */
export const dots = ({ canvas }: EditorPage, look: DotLook): Promise<readonly Place[]> =>
  canvas.locator(`[data-crop-dot="${look}"]`).evaluateAll((all) =>
    all.map((dot) => {
      const { x, y, width, height } = dot.getBoundingClientRect();
      return { x: x + width / 2, y: y + height / 2 };
    }),
  );

export const cropColumn = (page: Page): Locator => page.getByRole('region', { name: 'Crop', exact: true });
/** What the column says next to a word. */
export const numberOf = (page: Page, term: 'Strips' | 'Finished piece'): Locator =>
  cropColumn(page).getByRole('term').filter({ hasText: term }).locator('xpath=following-sibling::dd');

export async function openCropTool(editor: EditorPage): Promise<void> {
  await editor.button('Crop').click();
  await cropColumn(editor.page).waitFor();
  // Until the column is there, the canvas can be wider for a moment, and then everything on it moves.
  await editor.page.evaluate(
    () => new Promise((then) => requestAnimationFrame(() => requestAnimationFrame(then))),
  );
}
