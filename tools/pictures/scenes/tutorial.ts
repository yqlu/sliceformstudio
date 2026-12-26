import { ColorList } from '../../../tests/e2e/support/colorList.ts';
import type { EditorPage, Place } from '../../../tests/e2e/support/editorPage.ts';
import { switchTo } from '../../../tests/e2e/support/strips.ts';
import { at, far, shifted } from '../../../tests/e2e/support/tileParts.ts';
import {
  addColumn,
  edgeTowards,
  firstColumn,
  setOctagon,
  setSquare,
  stripsByDirection,
  takeTilesOut,
} from '../../../tests/e2e/support/tutorial.ts';
import { type Box, boxOf, type Scene } from '../scene.ts';

/** px. All pictures that aren't larger have this width, so that they look alike on the page. */
const WIDTH = 704;
/** Low, so that the tiles are small. The part has the palette, half of the canvas and the button that undoes. */
const JOINING = { width: 1024, height: 500 };
const LEFT = { x: 0, y: 0, width: WIDTH, height: JOINING.height };
/** In these, the canvas has that width. */
const CANVAS = { width: 200 + WIDTH, height: 500 };
const STRIPS = { width: 200 + WIDTH, height: 680 };
/** There is room for the panel next to the canvas. */
const PATTERNS = { width: 1024, height: 720 };
const CANVAS_AND_PANEL = { x: 200, y: 48, width: 824, height: 672 };

const open = { tiling: 'Octagons and squares' };

export const SCENES: readonly Scene[] = [
  {
    name: 'tutorial/start',
    window: { width: 1000, height: 620 },
    before: (editor) => editor.button(open.tiling).hover(),
    part: async (editor) => {
      const { x, y } = await boxOf(editor.page.getByRole('heading', { name: 'Start a design' }));
      return { x: x - 24, y: y - 24, width: 784, height: 296 };
    },
  },
  {
    name: 'tutorial/palette',
    open,
    window: JOINING,
    part: async () => LEFT,
    clip: async (hand, editor) => {
      await takeTilesOut(editor, hand);
      await hand.wait(0.6);
    },
  },
  {
    name: 'tutorial/joining',
    open,
    window: JOINING,
    before: (editor) => takeTilesOut(editor),
    part: async () => LEFT,
    clip: async (hand, editor) => {
      const corner = at(await firstColumn(editor), 0);
      await addColumn(editor, hand);
      await hand.wait(0.6);
      // The new octagon at the top comes off and is put back.
      await hand.moveTo(edgeTowards(corner, 180));
      await hand.wait(0.6);
      await hand.press();
      await hand.release();
      await hand.wait(0.8);
      await hand.click(editor.button('Undo'));
      await hand.wait(0.8);
    },
  },
  {
    name: 'tutorial/canvas',
    open,
    window: CANVAS,
    before: async (editor) => {
      await toFourColumns(editor);
      await editor.button('Zoom to fit').click();
    },
    part: async () => ({ ...LEFT, x: 200 }),
    clip: async (hand, editor) => {
      const { middle } = await editor.bounds();
      const onTile = shifted(middle, { x: 20 });
      await hand.drag(onTile, shifted(onTile, { x: 30, y: 16 }), 0.6);
      await hand.wait(0.2);
      const { right, top } = await editor.bounds();
      const corners = (await editor.groups()).flat().flatMap(({ vertices }) => vertices);
      const toTopRight = (place: Place) => far(place, { x: right, y: top });
      const vertex = corners.reduce((best, corner) =>
        toTopRight(corner) < toTopRight(best) ? corner : best,
      );
      await hand.drag(vertex, shifted(vertex, { x: 10, y: 55 }), 0.7);
      await hand.wait(0.2);
      await hand.click(editor.button('Undo'));
      await hand.moveTo(middle);
      await hand.scroll(-300, 0.5);
      await hand.wait(0.2);
      await hand.click(editor.button('Zoom to fit'));
      await hand.wait(0.8);
    },
  },
  {
    name: 'tutorial/octagon',
    open,
    window: PATTERNS,
    before: async (editor) => {
      await toFourColumns(editor);
      await editor.button('Zoom to fit').click();
      await setOctagon(editor);
    },
    part: async () => CANVAS_AND_PANEL,
  },
  {
    name: 'tutorial/square',
    open,
    window: PATTERNS,
    before: async (editor) => {
      await toFourColumns(editor);
      await editor.button('Zoom to fit').click();
      await setOctagon(editor);
      await editor.button('Apply').click();
      await setSquare(editor);
    },
    part: async () => CANVAS_AND_PANEL,
  },
  {
    name: 'tutorial/strips',
    open,
    window: STRIPS,
    before: toStrips,
    part: async () => ({ ...STRIPS, x: 200, y: 0, width: WIDTH }),
  },
  {
    name: 'tutorial/colors',
    open,
    window: STRIPS,
    before: toColors,
    part: async () => ({ x: 0, y: 48, width: STRIPS.width, height: STRIPS.height - 48 }),
  },
  {
    name: 'tutorial/save-picture',
    open,
    window: STRIPS,
    before: async (editor) => {
      await toColors(editor);
      await editor.button('Save picture').click();
    },
    part: dialogOf,
  },
  {
    name: 'tutorial/list',
    open,
    window: STRIPS,
    before: async (editor) => {
      await toColors(editor);
      await new ColorList(editor).caret('Blue').click();
    },
    part: async () => ({ x: 0, y: 48, width: STRIPS.width, height: 400 }),
  },
  {
    name: 'tutorial/template',
    open,
    window: { ...STRIPS, height: 740 },
    before: async (editor) => {
      await toColors(editor);
      await editor.button('Cutting template: Red').click();
      const dialog = editor.page.getByRole('dialog');
      await dialog.getByRole('combobox', { name: 'Sheet' }).selectOption('A4');
      await dialog.getByRole('button', { name: 'Zoom to fit' }).click();
    },
    part: dialogOf,
  },
];

/** Without its edge, where what is behind it can be seen. */
async function dialogOf(editor: EditorPage): Promise<Box> {
  const { x, y, width, height } = await boxOf(editor.page.getByRole('dialog'));
  return { x: x + 1, y: y + 1, width: width - 2, height: height - 2 };
}

/** The design at the end of step 3. */
async function toFourColumns(editor: EditorPage): Promise<void> {
  await takeTilesOut(editor);
  await addColumn(editor);
}

/** The design at the end of step 6. */
async function toStrips(editor: EditorPage): Promise<void> {
  await toFourColumns(editor);
  await setOctagon(editor);
  await editor.button('Apply').click();
  await setSquare(editor);
  await editor.button('Apply').click();
  await switchTo(editor.page, 'Strips');
  await editor.button('Zoom to fit').click();
  await editor.canvas.locator('path[data-strip]').first().waitFor({ state: 'attached' });
  await editor.page.mouse.move(0, 0);
}

/** The design at the end of step 7. */
async function toColors(editor: EditorPage): Promise<void> {
  await toStrips(editor);
  const { sideways, upright } = await stripsByDirection(editor);
  for (const { on } of sideways) await editor.page.mouse.click(on.x, on.y);
  await new ColorList(editor).pickBrush('Blue');
  for (const { on } of upright) await editor.page.mouse.click(on.x, on.y);
  await editor.page.mouse.move(0, 0);
}
