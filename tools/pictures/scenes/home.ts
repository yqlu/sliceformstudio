import { ColorList } from '../../../tests/e2e/support/colorList.ts';
import type { EditorPage } from '../../../tests/e2e/support/editorPage.ts';
import { switchTo } from '../../../tests/e2e/support/strips.ts';
import { type Box, boxOf, type Scene } from '../scene.ts';

/** The three steps are next to each other on the page, so their pictures have the same size. */
const STEP = { width: 384, height: 424 };

export const SCENES: readonly Scene[] = [
  {
    // A design as a picture, without a window around it.
    name: 'home/colored',
    open: { gallery: 'festival_colored' },
    before: async (editor) => {
      await switchTo(editor.page, 'Strips');
      const { middle } = await editor.canvasBox();
      await editor.page.mouse.move(middle.x, middle.y);
      await editor.page.mouse.wheel(0, -300);
    },
    part: async (editor) => inMiddle(editor, { width: 600, height: 281 }),
  },
  {
    name: 'home/tilings',
    window: { width: 1024, height: 800 },
    part: async (editor) => {
      const { x, y } = await boxOf(editor.page.getByRole('heading', { name: 'Regular tiles', exact: true }));
      return { x: x - 16, y: y - 16, ...STEP };
    },
  },
  {
    name: 'home/motif',
    open: { tiling: 'Hexagons' },
    window: { width: 1280, height: 620 },
    before: (editor) => editor.pencil(0).click(),
    part: async (editor) => {
      const { x, y } = await boxOf(editor.page.getByRole('region', { name: 'Hexagon' }));
      return { x, y, ...STEP };
    },
  },
  {
    name: 'home/strips',
    open: { tiling: 'Hexagons' },
    window: { width: 1024, height: 550 },
    before: async (editor) => {
      await switchTo(editor.page, 'Strips');
      const colors = new ColorList(editor);
      const directions = await stripsByDirection(editor);
      for (const [i, color] of ['Red', 'Purple', 'Blue'].entries()) {
        if (color !== 'Red') await colors.pickBrush(color);
        await colors.paint(...(directions[i] ?? []));
      }
      await editor.page.mouse.move(0, 0);
    },
    part: async (editor) => inMiddle(editor, STEP),
  },
];

async function inMiddle(editor: EditorPage, { width, height }: Omit<Box, 'x' | 'y'>): Promise<Box> {
  const { middle } = await editor.canvasBox();
  return { x: middle.x - width / 2, y: middle.y - height / 2, width, height };
}

/** The numbers of the strips that run in each of the three directions of a design with hexagons. */
async function stripsByDirection(editor: EditorPage): Promise<readonly (readonly number[])[]> {
  const strips = editor.canvas.locator('path[data-strip]');
  await strips.first().waitFor({ state: 'attached' });
  const directions = await strips.evaluateAll((paths) =>
    paths.map((path) => {
      if (!(path instanceof SVGPathElement)) throw new Error('Not a path');
      const length = path.getTotalLength();
      const [first, ...others] = [...Array(64).keys()].map((i) => path.getPointAtLength((i * length) / 64));
      if (!first) throw new Error('An empty path');
      const far = (from: DOMPoint) =>
        others.reduce((best, point) =>
          Math.hypot(point.x - from.x, point.y - from.y) > Math.hypot(best.x - from.x, best.y - from.y)
            ? point
            : best,
        );
      const end = far(first);
      const start = far(end);
      const turn = (Math.atan2(end.y - start.y, end.x - start.x) / Math.PI) * 3;
      return ((Math.round(turn) % 3) + 3) % 3;
    }),
  );
  return [0, 1, 2].map((direction) => directions.flatMap((other, i) => (other === direction ? [i + 1] : [])));
}
