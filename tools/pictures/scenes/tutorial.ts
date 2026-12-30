import { ColorList } from '../../../tests/e2e/support/colorList.ts';
import type { EditorPage, Place } from '../../../tests/e2e/support/editorPage.ts';
import { waitForPaper } from '../../../tests/e2e/support/paper.ts';
import { switchTo } from '../../../tests/e2e/support/strips.ts';
import { at, far, shifted } from '../../../tests/e2e/support/tileParts.ts';
import {
  addColumn,
  firstColumn,
  setOctagon,
  setSquare,
  stripsByDirection,
  takeTilesOut,
} from '../../../tests/e2e/support/tutorial.ts';
import { type Box, belowBar, besideColumn, boxOf, canvasAndPanel, type Scene } from '../scene.ts';

/** px. All pictures that aren't larger have this width, so that they look alike on the page. */
const WIDTH = 704;
/** Low, so that the tiles are small. The part has the palette, half of the canvas and the button that undoes. */
const JOINING = { width: 1024, height: 500 };
const LEFT = { x: 0, y: 0, width: WIDTH, height: JOINING.height };
/** In this one, the canvas has that width. */
const STRIPS = { width: 200 + WIDTH, height: 680 };
/**
 * The canvas with the bar above it. In a window of this width, the canvas begins right below the left edge of Save. In a narrower
 * one, it would begin below Redo, and Undo would be outside of the picture. As high as pictures of that width are.
 */
const BELOW_SAVE = { canvas: { width: 1024, height: 585 }, strips: { width: 1024, height: 796 } };
/** There is room for the panel next to the canvas. */
const PATTERNS = { width: 1024, height: 720 };

const open = { tiling: 'Octagons and squares' };

export const SCENES: readonly Scene[] = [
  {
    name: 'tutorial/start',
    window: { width: 1000, height: 620 },
    before: (editor) => editor.button(open.tiling).hover(),
    part: async (editor) => {
      const { x, y } = await boxOf(editor.page.getByRole('heading', { name: 'Start your own' }));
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
    // Wider than the others, because the bar with the button that detaches a tile is in the middle of the canvas.
    part: async () => ({ ...LEFT, width: 900 }),
    clip: async (hand, editor) => {
      await addColumn(editor, hand);
      // The new octagon at the top comes off and is put back.
      await hand.click(at(await firstColumn(editor), 0).middle);
      await hand.wait(0.4);
      await hand.click(editor.button('Detach this tile'));
      await hand.wait(0.8);
      await hand.click(editor.button('Undo'));
      await hand.wait(0.8);
    },
  },
  {
    name: 'tutorial/canvas',
    open,
    window: BELOW_SAVE.canvas,
    before: async (editor) => {
      await toFourColumns(editor);
      await editor.button('Zoom to fit').click();
    },
    part: besideColumn,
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
    part: canvasAndPanel,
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
    part: canvasAndPanel,
  },
  {
    name: 'tutorial/strips',
    open,
    window: BELOW_SAVE.strips,
    before: toStrips,
    part: besideColumn,
  },
  {
    name: 'tutorial/colors',
    open,
    window: STRIPS,
    before: toColors,
    part: belowBar,
  },
  {
    name: 'tutorial/export-image',
    open,
    window: STRIPS,
    before: async (editor) => {
      await toColors(editor);
      await editor.button('Export image').click();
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
    part: async (editor) => ({ ...(await belowBar(editor)), height: 400 }),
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
  {
    name: 'tutorial/assembly',
    open,
    window: STRIPS,
    is3D: true,
    before: async (editor) => {
      await toColors(editor);
      await switchTo(editor.page, '3D');
      await waitForPaper(editor);
    },
    part: belowBar,
    clip: async (hand, editor) => {
      const { middle } = await editor.canvasBox();
      // There and back, because red strips can be told apart best from where they go from the left to the right.
      await hand.moveTo(shifted(middle, { x: 90 }));
      await hand.press();
      await hand.moveTo(shifted(middle, { x: -90, y: -30 }), 1);
      await hand.moveTo(shifted(middle, { x: 75, y: -20 }), 1);
      await hand.release();
      const list = new ColorList(editor);
      await hand.click(list.caret('Red'));
      const first = list.region.getByRole('button', { name: /^Strip \d/ }).first();
      await hand.moveTo(first, 0.4);
      // At once, because a row that is held can be dragged.
      await first.click();
      await hand.wait(1.4);
      for (let i = 0; i < 2; i++) {
        await editor.page.keyboard.press('ArrowDown');
        await hand.wait(1.2);
      }
    },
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
