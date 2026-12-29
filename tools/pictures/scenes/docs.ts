import type { Locator } from '@playwright/test';
import { defined, strandIndex } from '../../../src/core/brand.ts';
import type { SegmentRef } from '../../../src/core/optimize/constraint.ts';
import { ColorList } from '../../../tests/e2e/support/colorList.ts';
import { cropColumn, cropOutline } from '../../../tests/e2e/support/crop.ts';
import type { EditorPage, Place } from '../../../tests/e2e/support/editorPage.ts';
import { LinesTool } from '../../../tests/e2e/support/linesTool.ts';
import { switchTo } from '../../../tests/e2e/support/strips.ts';
import { far, shifted } from '../../../tests/e2e/support/tileParts.ts';
import {
  fifthOfPenrose,
  fileOf,
  rowsOfStars,
  siteDesign,
  threeQuartersOfRing,
  withoutFillers,
} from '../designs.ts';
import {
  aroundTiles,
  type Box,
  belowBar,
  besideColumn,
  boxOf,
  canvasAndPanel,
  type Scene,
} from '../scene.ts';

/** About as wide as text is on the page, so that hardly anything gets smaller. The palette is still beside the canvas. */
const WINDOW = { width: 780, height: 560 };

/** Wider, so that a design in 3D is still large beside the list of its colors */
const PAPER = { width: 960, height: 720 };

/** Where the strips are going to be, which nothing in the drawing of them says. */
let strips: Box;

export const SCENES: readonly Scene[] = [
  {
    name: 'docs/new-tile',
    window: { width: 860, height: 760 },
    before: async (editor) => {
      await editor.button('Add tile').click();
      await editor.page.getByRole('tab', { name: 'Sides and angles' }).click();
      await editor.button('Kite').click();
      await moveAway(editor);
    },
    part: dialog,
  },
  {
    name: 'docs/filling',
    window: { width: 780, height: 520 },
    before: async (editor) => {
      await editor.openText(fileOf(withoutFillers('12filler')), 'without_fillers');
      await moveAway(editor);
    },
    part: belowBar,
    clip: async (hand, editor) => {
      const { middle } = await editor.bounds();
      const tiles = (await editor.groups()).flat().map((tile) => tile.middle);
      // The gap is in the middle of four tiles.
      const near = tiles.toSorted((a, b) => far(a, middle) - far(b, middle));
      const [center = middle, beside = middle] = near;
      const step = { x: beside.x - center.x, y: beside.y - center.y };
      const gap = shifted(center, { x: (step.x - step.y) / 2, y: (step.x + step.y) / 2 });
      await hand.moveTo(shifted(middle, { x: 250, y: 150 }), 0);
      await hand.moveTo(gap, 0.8);
      await hand.wait(0.4);
      await hand.press();
      await hand.release();
      await hand.wait(0.6);
      await hand.click(editor.page.getByRole('button', { name: /^Fill all/ }));
      await hand.wait(1.2);
    },
  },
  {
    name: 'docs/adding',
    open: { tiling: 'Octagons and squares' },
    window: { width: 780, height: 460 },
    before: clearCanvas,
    part: belowBar,
    clip: async (hand, editor) => {
      const { middle } = await editor.canvasBox();
      await hand.moveTo(middle, 0);
      await hand.drag(cardOf(editor, 'Octagon'), shifted(middle, { x: -60, y: -20 }));
      await hand.wait(0.4);
      const { edges } = await editor.tile(0);
      // Held by an edge, it is joined where it is let go.
      const { x, y, width } = await boxOf(cardOf(editor, 'Square'));
      await hand.drag({ x: x + width / 2, y: y + 3 }, mostRight(edges), 1.4);
      await hand.moveTo(shifted(middle, { x: 160, y: 120 }), 0.6);
      await hand.wait(0.8);
    },
  },
  {
    name: 'docs/moving',
    open: { tiling: 'Hexagons' },
    window: { width: 780, height: 460 },
    before: async (editor) => {
      await zoomOnMiddle(editor, 450);
      await moveAway(editor);
    },
    part: ({ canvas }) => canvas,
    clip: async (hand, editor) => {
      const { middle } = await editor.canvasBox();
      await hand.moveTo(shifted(middle, { x: -180, y: 130 }), 0);
      await hand.drag(middle, shifted(middle, { x: 110, y: -40 }));
      await hand.wait(0.3);
      const { right, middle: center } = await editor.bounds();
      const corners = (await editor.groups()).flat().flatMap(({ vertices }) => vertices);
      const corner = nearest(corners, { x: right, y: center.y });
      await hand.drag(corner, turned(corner, center, 0.5));
      await hand.wait(0.3);
      const free = shifted(middle, { x: -110, y: 60 });
      await hand.drag(free, shifted(free, { x: -100, y: 30 }));
      await hand.wait(0.3);
      await hand.moveTo((await editor.bounds()).middle, 0.6);
      await hand.scroll(-350);
      await hand.wait(0.3);
      await hand.scroll(350);
      await hand.wait(0.6);
    },
  },
  {
    name: 'docs/joining',
    open: { tiling: 'Hexagons, squares and triangles' },
    window: { width: 780, height: 460 },
    before: async (editor) => {
      await clearCanvas(editor);
      const { middle } = await editor.canvasBox();
      await place(editor, 'Hexagon', shifted(middle, { x: 50 }), 1);
      await place(editor, 'Triangle', shifted(middle, { x: -190, y: 90 }), 2);
      await place(editor, 'Square', shifted(middle, { x: -160, y: -80 }), 1);
      await editor.button('Select nothing').click();
      await letGoOfKeys(editor);
    },
    part: ({ canvas }) => canvas,
    clip: async (hand, editor) => {
      const { middle } = await editor.canvasBox();
      await hand.moveTo(shifted(middle, { x: -40, y: 170 }), 0);
      const edgesOf = async (sides: number) => (await editor.tileWith(sides)).edges;
      // One edge after the other,
      await hand.click(mostRight(await edgesOf(4)));
      await hand.wait(0.3);
      await hand.click(nearest(await edgesOf(6), shifted(middle, { x: -60, y: -40 })));
      // or one edge dragged onto the other. Under a mouse that stays there, a new join would turn red.
      await hand.drag(
        mostRight(await edgesOf(3)),
        nearest(await edgesOf(6), shifted(middle, { y: 80 })),
        1.4,
      );
      const joined = nearest(await edgesOf(6), nearest(await edgesOf(4), middle));
      await hand.moveTo(joined, 0.8);
      await hand.wait(0.6);
      await hand.press();
      await hand.release();
      await hand.moveTo(shifted(middle, { x: 180, y: 150 }), 0.6);
      await hand.wait(0.6);
    },
  },
  {
    name: 'docs/seam',
    open: { tiling: 'Girih tiles' },
    window: { width: 780, height: 520 },
    before: (editor) => moveAway(editor),
    part: ({ canvas }) => canvas,
    clip: async (hand, editor) => {
      const { middle, left, right, top } = await editor.bounds();
      const edges = (await editor.groups()).flat().flatMap((tile) => tile.edges);
      const joined = edges.filter((edge, i) => edges.some((other, k) => k !== i && far(edge, other) < 1));
      const at = (x: number, y: number) =>
        nearest(joined, { x: left + (right - left) * x, y: top + (middle.y - top) * 2 * y });
      await hand.moveTo(shifted(middle, { x: 230, y: 160 }), 0);
      await hand.moveTo(at(0.3, 0.42), 0.8);
      await hand.wait(0.5);
      await hand.press();
      await hand.release();
      await hand.wait(0.4);
      await hand.moveTo(at(0.75, 0.6), 0.8);
      await hand.wait(0.6);
      await hand.press();
      await hand.release();
      await hand.wait(0.5);
      await hand.click(editor.page.getByRole('button', { name: /^Split into/ }));
      await hand.wait(0.3);
      // The smaller part is in front.
      const [part = []] = (await editor.groups()).slice(-1);
      const { middle: held } = part[0] ?? { middle };
      await hand.drag(held, shifted(held, { x: 20, y: held.y < middle.y ? -60 : 60 }), 0.9);
      await hand.wait(0.8);
    },
  },
  {
    name: 'docs/detaching',
    open: { tiling: 'Girih tiles' },
    window: { width: 780, height: 520 },
    before: aboutToDetach,
    part: ({ canvas }) => canvas,
  },
  {
    name: 'docs/copying',
    window: { width: 980, height: 540 },
    before: async (editor) => {
      await editor.openText(fileOf(fifthOfPenrose()), 'fifth');
      const { middle } = await editor.canvasBox();
      await zoomOnMiddle(editor, 870);
      const { middle: now } = await editor.bounds();
      const free = shifted(middle, { x: 200, y: 180 });
      await editor.drag(free, shifted(free, { x: middle.x + 255 - now.x, y: middle.y - 90 - now.y }));
    },
    part: ({ canvas }) => canvas,
    clip: async (hand, editor) => {
      const spare = await editor.bounds();
      const { middle } = await editor.canvasBox();
      // The lowest corner of a fifth is the middle of the whole.
      const tip = { x: spare.middle.x, y: spare.bottom };
      const center = shifted(middle, { x: -130, y: 25 });
      const toCenter = { x: center.x - tip.x, y: center.y - tip.y };
      const edges = (await editor.groups()).flat().flatMap((tile) => tile.edges);
      const [from, to] = edgesOneFifthApart(edges, tip);
      // This one stays beside the others, and only copies of it are dragged. In the end, it is the last of the five.
      const handle = shifted(spare.middle, { y: -30 });
      const copy = async (): Promise<Place> => {
        const before = await editor.bounds();
        await hand.click(handle, 0.4);
        await hand.click(editor.button('Copy'), 0.5);
        const { right, bottom } = await editor.bounds();
        return { x: right - before.right, y: bottom - before.bottom };
      };
      await hand.moveTo(shifted(middle, { x: 100, y: 180 }), 0);
      const by = await copy();
      await hand.drag(shifted(handle, by), shifted(handle, toCenter), 0.9);
      for (const turns of [0, 1, 2]) {
        await copy();
        await hand.drag(shifted(from, by), turned(shifted(to, toCenter), center, turns), 0.9);
      }
      await hand.drag(from, turned(shifted(to, toCenter), center, 3), 0.9);
      await hand.moveTo(shifted(middle, { x: 200, y: 180 }), 0.5);
      await hand.wait(1);
    },
  },
  {
    name: 'docs/overlapping',
    // The canvas begins right below the left edge of Save.
    window: { width: 1024, height: 528 },
    before: async (editor) => {
      await editor.openText(fileOf(threeQuartersOfRing()), 'ring');
      await zoomOnMiddle(editor, 400);
      const { middle } = await editor.canvasBox();
      const { middle: now } = await editor.bounds();
      const free = shifted(middle, { x: 300, y: 180 });
      await editor.drag(free, shifted(free, { x: middle.x - 190 - now.x, y: middle.y - now.y }));
      await moveAway(editor);
    },
    part: besideColumn,
    clip: async (hand, editor) => {
      const { middle } = await editor.canvasBox();
      // Between the ring and the menu.
      const free = shifted(middle, { x: -25, y: 185 });
      await hand.moveTo(free, 0);
      await hand.click(editor.button('More options'), 0.9);
      await hand.wait(0.2);
      await hand.click(editor.page.getByRole('menuitemcheckbox', { name: 'Let tiles overlap' }), 0.5);
      await hand.wait(0.5);
      await hand.click(free, 0.6);
      // The third of the five tiles is opposite the open quarter.
      const { middle: handle } = await editor.tile(0, 2);
      await hand.click(handle, 0.6);
      await hand.click(editor.button('Copy'), 0.6);
      const copy = await editor.tile(1, 2);
      await hand.drag(copy.middle, shifted(copy.middle, { x: 360 }), 1);
      const [end, start] = [(await editor.tile(0, 4)).edges[1], (await editor.tile(1, 0)).edges[3]];
      if (!end || !start) throw new Error('An end is missing');
      await hand.wait(0.2);
      await hand.drag(start, end, 1.4);
      await hand.moveTo(shifted(middle, { x: 60, y: 60 }), 0.6);
      await hand.wait(0.6);
      // All of it is one group now.
      const { middle: held } = await editor.tile(0, 2);
      await hand.drag(held, shifted(held, { x: 190 }), 1);
      await hand.wait(0.4);
      // Without the blue, the second turn is easier to tell from the first.
      await hand.click(shifted(middle, { x: 300, y: 120 }), 0.6);
      await hand.wait(1.2);
    },
  },
  {
    name: 'docs/motif',
    open: { tiling: 'Decagons' },
    window: { width: 1024, height: 720 },
    before: async (editor) => {
      await editor.pencil(0).click();
      await moveAway(editor);
    },
    part: canvasAndPanel,
  },
  {
    name: 'docs/inferred',
    window: { width: 1100, height: 520 },
    before: (editor) => editor.openText(fileOf(rowsOfStars([50, 57, 64, 71, 78])), 'stars'),
    part: (editor) => aroundTiles(editor, 8),
  },
  {
    name: 'docs/crop-tool',
    open: { gallery: 'festival' },
    window: WINDOW,
    before: async (editor) => {
      const { page } = editor;
      await editor.button('Crop').click();
      await cropColumn(page).waitFor();
      const corners = await cropOutline(editor);
      const corner = nearest(corners, { x: 10_000, y: 10_000 });
      await page.mouse.click(corner.x, corner.y);
      await moveAway(editor);
      await page.mouse.move(corner.x, corner.y);
      await page.waitForTimeout(400);
    },
    part: belowBar,
  },
  {
    name: 'docs/crop-tiles',
    open: { gallery: 'festival' },
    window: { width: 900, height: 700 },
    before: async (editor) => {
      await zoomOnMiddle(editor, 160);
      await moveAway(editor);
    },
    part: (editor) => aroundTiles(editor, 6),
  },
  {
    name: 'docs/crop-strips',
    open: { gallery: 'festival' },
    window: { width: 900, height: 700 },
    before: async (editor) => {
      await zoomOnMiddle(editor, 160);
      // The rim has no strips, but the text below them.
      strips = await aroundTiles(editor, -36);
      await switchTo(editor.page, 'Strips');
    },
    part: async () => strips,
  },
  {
    name: 'docs/adjust-offers',
    open: { gallery: 'optimize_example' },
    window: WINDOW,
    before: async (editor) => {
      const tool = new LinesTool(editor);
      await tool.open();
      await pickBoth(tool, IN_ONE_LINE);
      await zoomOnMiddle(editor, 450);
      await moveAway(editor);
    },
    part: belowBar,
  },
  {
    name: 'docs/adjust-points',
    open: { gallery: 'optimize_example' },
    window: WINDOW,
    before: async (editor) => {
      const tool = new LinesTool(editor);
      await tool.open();
      await pickBoth(tool, AS_FAR_AS_CROSSINGS);
      await zoomOnMiddle(editor, -200);
      await moveAway(editor);
    },
    part: async (editor) => {
      const { middle } = await editor.canvasBox();
      return { x: middle.x - 200, y: middle.y - 130, width: 400, height: 260 };
    },
  },
  {
    name: 'docs/adjust-met',
    open: { gallery: 'optimize_example' },
    window: WINDOW,
    before: async (editor) => {
      const tool = new LinesTool(editor);
      await tool.open();
      await pickBoth(tool, IN_ONE_LINE);
      await tool.offer('Collinear').click();
      await pickBoth(tool, ANGLE);
      await editor.button('More').click();
      await tool.offer('Angle of').click();
      await tool.row(2).getByRole('textbox', { name: 'Angle of' }).fill('60');
      await editor.page.keyboard.press('Enter');
      await tool.run();
      await editor.button('Zoom to fit').click();
      await zoomOnMiddle(editor, -850);
      await moveAway(editor);
    },
    part: belowBar,
  },
  {
    name: 'docs/strips',
    open: { gallery: 'festival_colored' },
    window: { width: 780, height: 620 },
    before: async (editor) => {
      await switchTo(editor.page, 'Strips');
      await new ColorList(editor).caret('Red').click();
      await moveAway(editor);
    },
    part: belowBar,
  },
  {
    name: 'docs/template',
    open: { gallery: 'festival_colored' },
    window: { width: 860, height: 780 },
    before: async (editor) => {
      await switchTo(editor.page, 'Strips');
      await new ColorList(editor).scissors('Red').click();
      const { x, y } = await boxOf(editor.page.getByText('mm', { exact: true }).first());
      await zoom(editor, { x: x + 150, y: y + 45 }, -1050);
      await moveAway(editor);
    },
    part: dialog,
  },
  {
    name: 'docs/paper',
    open: { gallery: 'hibiscus_colored' },
    window: PAPER,
    is3D: true,
    before: (editor) => switchTo(editor.page, '3D'),
    part: belowBar,
  },
  {
    name: 'docs/paper-lifted',
    open: { gallery: 'hibiscus_colored' },
    window: PAPER,
    is3D: true,
    before: async (editor) => {
      await switchTo(editor.page, '3D');
      const list = new ColorList(editor);
      await list.caret('Pink').click();
      await list.row(4).click();
      // This strip goes from the left to the right. Closer, but the line at the bottom doesn't lie on the design.
      const { middle } = await editor.canvasBox();
      await editor.drag(middle, shifted(middle, { x: 18 }));
      await editor.page.mouse.wheel(0, -90);
      await editor.page.mouse.move(middle.x, middle.y);
      await editor.page.mouse.down({ button: 'right' });
      await editor.page.mouse.move(middle.x, middle.y - 14);
      await editor.page.mouse.up({ button: 'right' });
      await moveAway(editor);
    },
    part: belowBar,
  },
];

const moveAway = ({ page }: EditorPage) => page.mouse.move(0, 0);

/** Three tiles of a group are selected, and a line shows where they would come off. */
export async function aboutToDetach(editor: EditorPage): Promise<void> {
  const { middle, left, top } = await editor.bounds();
  const tiles = (await editor.groups()).flat();
  // Beside each other, on the left of the one in the middle.
  const from = { x: left + (middle.x - left) * 0.75, y: top + (middle.y - top) * 0.6 };
  const chosen = tiles.toSorted((a, b) => far(a.middle, from) - far(b.middle, from)).slice(0, 3);
  for (const [i, { middle: at }] of chosen.entries()) {
    if (i > 0) await editor.page.keyboard.down('Shift');
    await editor.page.mouse.click(at.x, at.y);
  }
  await editor.page.keyboard.up('Shift');
  await editor.button('Detach these 3 tiles').hover();
  // Long enough for the tooltip.
  await editor.page.waitForTimeout(900);
}

/** Without the last px on all sides, where the page behind it can be seen. */
async function dialog({ page }: EditorPage): Promise<Box> {
  const { x, y, width, height } = await boxOf(page.getByRole('dialog'));
  return {
    x: Math.ceil(x) + 1,
    y: Math.ceil(y) + 1,
    width: Math.floor(width) - 3,
    height: Math.floor(height) - 3,
  };
}

/** The tiles stay in the palette. */
async function clearCanvas(editor: EditorPage): Promise<void> {
  await editor.page.keyboard.press('n');
  await letGoOfKeys(editor);
}

/** Whoever uses the mouse doesn't see what only the keyboard needs. */
const letGoOfKeys = ({ page }: EditorPage): Promise<void> =>
  page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });

/** Turns the wheel. Down is positive and makes everything smaller. */
async function zoom({ page }: EditorPage, { x, y }: Place, px: number): Promise<void> {
  await page.mouse.move(x, y);
  await page.mouse.wheel(0, px);
}

const zoomOnMiddle = async (editor: EditorPage, px: number): Promise<void> =>
  zoom(editor, (await editor.canvasBox()).middle, px);

/** The drawing of a tile in the palette. */
const cardOf = ({ palette }: EditorPage, name: string): Locator =>
  palette.getByRole('listitem').filter({ hasText: name }).locator('svg').first();

/** Drags a tile to the canvas, and turns it by a few steps of 15 degrees. */
async function place(editor: EditorPage, name: string, to: Place, steps: number): Promise<void> {
  const card = cardOf(editor, name);
  await card.scrollIntoViewIfNeeded();
  const { x, y, width, height } = await boxOf(card);
  await editor.drag({ x: x + width / 2, y: y + height / 2 }, to);
  for (let i = 0; i < steps; i++) await editor.page.keyboard.press('r');
  await letGoOfKeys(editor);
}

const nearest = (places: readonly Place[], to: Place): Place =>
  places.reduce((best, other) => (far(other, to) < far(best, to) ? other : best));
const mostRight = (places: readonly Place[]): Place =>
  places.reduce((best, other) => (other.x > best.x ? other : best));

/** By fifths of a full turn, clockwise. */
function turned({ x, y }: Place, around: Place, fifths: number): Place {
  const angle = (fifths * 2 * Math.PI) / 5;
  const [dx, dy] = [x - around.x, y - around.y];
  return {
    x: around.x + dx * Math.cos(angle) - dy * Math.sin(angle),
    y: around.y + dx * Math.sin(angle) + dy * Math.cos(angle),
  };
}

/** Two edges of a fifth that meet once there is another one next to it. */
function edgesOneFifthApart(edges: readonly Place[], tip: Place): readonly [Place, Place] {
  for (const from of edges) {
    const to = edges.find((other) => far(turned(from, tip, 1), other) < 1);
    if (to) return [from, to];
  }
  throw new Error('This is no fifth');
}

/** The lines of a tile in the design that these pictures show, by its place in the group. */
const EXAMPLE = siteDesign('gallery/optimize_example');
const lineOf = (tile: number, strand: number, from: number, to: number): SegmentRef => ({
  strand: { tile: defined(EXAMPLE.groups[0]?.tiles[tile], 'tile').id, strand: strandIndex(strand) },
  from,
  to,
});
const IN_ONE_LINE = [lineOf(1, 0, 0, 1), lineOf(2, 5, 13, 14)] as const;
const ANGLE = [lineOf(1, 0, 1, 3), lineOf(1, 2, 6, 8)] as const;
const AS_FAR_AS_CROSSINGS = [lineOf(1, 0, 1, 2), lineOf(1, 2, 7, 8)] as const;

async function pickBoth(tool: LinesTool, lines: readonly [SegmentRef, SegmentRef]): Promise<void> {
  for (const line of lines) await tool.pick(EXAMPLE, line);
}
