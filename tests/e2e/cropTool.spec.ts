import type { Page } from '@playwright/test';
import { freeEdges } from '../../src/core/commands/edges.ts';
import { isSamePicked } from '../../src/core/crop/pick.ts';
import { openDesign } from '../../src/core/file/openDesign.ts';
import type { Design } from '../../src/core/model/design.ts';
import { indexDesign } from '../../src/core/model/designIndex.ts';
import { traceDesign } from '../../src/core/trace/traceDesign.ts';
import { corpusText } from '../support/recordings.ts';
import { savedText } from '../support/savedFile.ts';
import {
  cropColumn,
  cropOutline,
  dashedLine,
  dots,
  nextOutline,
  numberOf,
  openCropTool,
} from './support/crop.ts';
import { design, place, SQUARE } from './support/designs.ts';
import type { EditorPage, Place } from './support/editorPage.ts';
import { downloadBy } from './support/files.ts';
import { stripsOf, switchTo } from './support/strips.ts';
import { expect, test } from './support/test.ts';
import { at, colorAt, detach, drawnOn, far, shifted } from './support/tileParts.ts';

const REAL_CROPS = [
  ...[
    'cathedral',
    'festival',
    'fireworks',
    'foliage',
    'girih_i',
    'hibiscus',
    'lucky_7',
    'medallion',
    'nebula',
  ],
  'whirlpool',
]
  .map((name) => `gallery/${name}`)
  .concat(['old/garden_cropped_v02', 'old/mandala_cropped', 'old/octamania']);

let made = 0;
function read(text: string): Design {
  const opened = openDesign(text, () => `read${made++}`);
  if (!opened.ok) throw new Error(opened.error.kind);
  return opened.value;
}
async function saved(page: Page): Promise<Design> {
  return read((await downloadBy(page, () => page.keyboard.press('Control+s'))).text);
}
const lengthsOf = (design: Design) =>
  traceDesign(design).flatMap(({ strips }) =>
    strips.map(({ lengths }) => lengths.map((part) => part.map((length) => length.toFixed(3)))),
  );
const undo = (editor: EditorPage) => editor.page.keyboard.press('Control+z');
const click = ({ page }: EditorPage, { x, y }: Place) => page.mouse.click(x, y);
const point = ({ page }: EditorPage, { x, y }: Place) => page.mouse.move(x, y);
/** Whether two lists have the same places, in any order. */
const isSame = (some: readonly Place[], others: readonly Place[]) =>
  some.length === others.length && some.every((one) => others.some((other) => far(one, other) < 0.5));

/** Opens Festival in the tool, without its crop. Returns where that was, from the top left corner of the square on. */
async function openUncropped(editor: EditorPage): Promise<readonly [Place, Place, Place, Place]> {
  await editor.open('festival');
  const corners = await dashedLine(editor);
  await openCropTool(editor);
  await editor.button('Remove crop').click();
  expect(await cropOutline(editor)).toEqual([]);
  const [left, top] = [Math.min(...corners.map(({ x }) => x)), Math.min(...corners.map(({ y }) => y))];
  const [right, bottom] = [Math.max(...corners.map(({ x }) => x)), Math.max(...corners.map(({ y }) => y))];
  return [
    { x: left, y: top },
    { x: right, y: top },
    { x: right, y: bottom },
    { x: left, y: bottom },
  ];
}

for (const name of REAL_CROPS) {
  test(`the crop of ${name} can be picked exactly`, async ({ editor, page }) => {
    const text = corpusText(name);
    await editor.openText(text);
    const corners = await dashedLine(editor);
    await openCropTool(editor);
    await editor.button('Remove crop').click();
    for (const corner of corners) await click(editor, corner);
    expect(await cropOutline(editor)).toHaveLength(corners.length);
    const [before, after] = [read(text), await saved(page)];
    const [crop, picked] = [before, after].map(({ groups }) => at(groups, 0).crop?.corners ?? []);
    expect(isSamePicked(picked ?? [], crop ?? [])).toBe(true);
    // It is worth more than the places of the corners that every strip is as long as before.
    expect(lengthsOf(after)).toEqual(lengthsOf(before));
  });
}

test('one click crops through the outer centers, and shows beforehand how far', async ({ editor, page }) => {
  const square = await openUncropped(editor);
  const button = editor.button('Default: through the outer centers');
  await expect(numberOf(page, 'Strips')).toHaveText('78');
  await button.hover();
  await expect.poll(async () => isSame(await nextOutline(editor), square)).toBe(true);
  await expect(numberOf(page, 'Strips')).toHaveText('50 of 78');
  await expect(numberOf(page, 'Finished piece')).toHaveText('217.6 × 217.6 mm');
  expect(await cropOutline(editor)).toEqual([]);
  await button.click();
  expect(isSame(await cropOutline(editor), square)).toBe(true);
  await expect(button).toBeDisabled();
  await editor.button('Done').click();
  expect(isSame(await dashedLine(editor), square)).toBe(true);
});

test('dots and a line come first, and nothing is cut off before there are three points', async ({
  editor,
  page,
}) => {
  const [a, b, c, d] = await openUncropped(editor);
  const pale = editor.canvas.locator('[data-crop-pale]');
  await expect(page.getByText('Pick three points or more')).toBeVisible();
  await click(editor, a);
  await expect(page.getByText('Pick two more points.')).toBeVisible();
  expect(isSame(await dots(editor, 'corner'), [a])).toBe(true);
  await click(editor, b);
  await expect(page.getByText('Pick one more point.')).toBeVisible();
  expect(isSame(await cropOutline(editor), [a, b])).toBe(true);
  await expect(pale).toHaveCount(0);

  await point(editor, c);
  expect(isSame(await nextOutline(editor), [a, b, c])).toBe(true);
  await expect(page.getByText('Pick one more point.')).toBeVisible();
  await click(editor, c);
  expect(isSame(await cropOutline(editor), [a, b, c])).toBe(true);
  await expect(pale).toHaveCount(1);

  // The numbers are those of the square already.
  await point(editor, d);
  expect(isSame(await cropOutline(editor), [a, b, c])).toBe(true);
  expect(isSame(await nextOutline(editor), [a, b, c, d])).toBe(true);
  await expect(numberOf(page, 'Strips')).toHaveText('50 of 78');
  await expect(page.getByText('Click to crop as far as the dashed line.')).toBeVisible();
});

test('undo goes back point by point, and redo comes back the same way', async ({ editor }) => {
  const [a, b, c] = await openUncropped(editor);
  for (const corner of [a, b, c]) await click(editor, corner);
  await editor.canvas.hover({ position: { x: 5, y: 5 } });
  const states = [[a, b, c], [a, b], [a], []];
  for (const state of states) {
    await expect.poll(async () => isSame(await dots(editor, 'corner'), state)).toBe(true);
    await undo(editor);
  }
  // That last one has brought the first crop back.
  expect(await cropOutline(editor)).toHaveLength(4);
  await expect(editor.button('Undo')).toHaveAttribute('aria-disabled', 'true');
  for (const state of states.toReversed()) {
    await editor.page.keyboard.press('Control+y');
    await expect.poll(async () => isSame(await dots(editor, 'corner'), state)).toBe(true);
  }
});

test('only points that change something light up', async ({ editor }) => {
  await editor.open('festival');
  const corners = await dashedLine(editor);
  await openCropTool(editor);
  const tiles = (await editor.groups()).flat();
  const isLit = async () =>
    (await dots(editor, 'next')).length +
      (await dots(editor, 'remove')).length +
      (await nextOutline(editor)).length >
    0;
  const middle = {
    x: (at(corners, 0).x + at(corners, 2).x) / 2,
    y: (at(corners, 0).y + at(corners, 2).y) / 2,
  };
  const inside = tiles.reduce((a, b) => (far(b.middle, middle) < far(a.middle, middle) ? b : a));
  for (const spot of [inside.middle, at(inside.edges, 0), at(inside.vertices, 0)]) {
    await point(editor, spot);
    expect(await isLit()).toBe(false);
  }
  // The center of an outer tile lies on the border. Its corners and edges beyond that don't.
  const outer = tiles.reduce((a, b) =>
    b.middle.y < a.middle.y + 1 && Math.abs(b.middle.x - middle.x) < Math.abs(a.middle.x - middle.x) ? b : a,
  );
  await point(editor, shifted(outer.middle, { y: -8 }));
  expect(await isLit()).toBe(false);
  const highest = outer.vertices.reduce((a, b) => (b.y < a.y ? b : a));
  await point(editor, highest);
  expect(isSame(await dots(editor, 'next'), [highest])).toBe(true);
});

test('a corner turns red, and a click takes it away', async ({ editor, page }) => {
  await editor.open('festival');
  const corners = await dashedLine(editor);
  await openCropTool(editor);
  const corner = at(corners, 0);
  await point(editor, corner);
  expect(isSame(await dots(editor, 'remove'), [corner])).toBe(true);
  await page.mouse.dblclick(corner.x, corner.y);
  // The second click has done nothing, and nothing is offered before the mouse has been somewhere else.
  expect(isSame(await cropOutline(editor), corners.slice(1))).toBe(true);
  expect(await nextOutline(editor)).toEqual([]);
  await point(editor, { x: 5, y: 400 });
  await point(editor, corner);
  expect(isSame(await nextOutline(editor), corners)).toBe(true);
  await page.mouse.dblclick(corner.x, corner.y);
  expect(isSame(await cropOutline(editor), corners)).toBe(true);
  expect(await dots(editor, 'remove')).toEqual([]);
  // Undo under a resting mouse makes it react again.
  await undo(editor);
  await expect.poll(async () => isSame(await nextOutline(editor), corners)).toBe(true);
});

test('a corner can be dragged to another point, and the rest of the canvas moves the view', async ({
  editor,
}) => {
  await editor.open('festival');
  const corners = await dashedLine(editor);
  await openCropTool(editor);
  const corner = corners.reduce((a, b) => (b.x + b.y > a.x + a.y ? b : a));
  const others = corners.filter((other) => other !== corner);
  const tiles = (await editor.groups()).flat();
  const further = tiles.filter(({ middle }) => middle.x < corner.x - 60 && middle.y < corner.y - 60);
  const goal = further.reduce((a, b) => (far(b.middle, corner) < far(a.middle, corner) ? b : a)).middle;

  // Escape puts it back.
  await editor.drag(corner, goal, {
    meanwhile: async () => {
      expect(isSame(await cropOutline(editor), [...others, goal])).toBe(true);
      await editor.page.keyboard.press('Escape');
    },
  });
  expect(isSame(await cropOutline(editor), corners)).toBe(true);
  await editor.drag(corner, goal);
  expect(isSame(await cropOutline(editor), [...others, goal])).toBe(true);
  // Inside of the others, it isn't needed.
  const inside = tiles.reduce((a, b) => (b.middle.x + b.middle.y < a.middle.x + a.middle.y ? b : a));
  await editor.drag(goal, shifted(inside.middle, { x: 30, y: 30 }));
  expect(await cropOutline(editor)).toHaveLength(3);
  await undo(editor);
  await undo(editor);
  await expect(editor.button('Undo')).toHaveAttribute('aria-disabled', 'true');

  const middle = at(tiles, 20).middle;
  await editor.drag(middle, shifted(middle, { x: 40, y: 10 }));
  expect(
    isSame(
      await cropOutline(editor),
      corners.map((other) => shifted(other, { x: 40, y: 10 })),
    ),
  ).toBe(true);
});

test('undo ends the drag of a corner, and redo is still there', async ({ editor }) => {
  await editor.open('festival');
  await openCropTool(editor);
  const corners = await cropOutline(editor);
  const [first] = corners;
  if (!first) throw new Error('A crop was expected');
  await click(editor, first);
  await expect.poll(() => cropOutline(editor)).toHaveLength(corners.length - 1);
  const left = await cropOutline(editor);
  const held = at(left, 0);
  const { middle } = await editor.canvasBox();
  await editor.drag(held, middle, {
    // Another finger can reach the button in the meantime.
    meanwhile: () => editor.button('Undo').dispatchEvent('click'),
  });
  expect(isSame(await cropOutline(editor), corners)).toBe(true);
  await editor.button('Redo').click();
  expect(isSame(await cropOutline(editor), left)).toBe(true);
});

test.describe('when tiles of Festival come and go', () => {
  /** Takes the lower right tile off. */
  async function detachCorner(editor: EditorPage): Promise<void> {
    const tiles = (await editor.groups()).flat();
    const corner = tiles.reduce((a, b) => (b.middle.x + b.middle.y > a.middle.x + a.middle.y ? b : a));
    await detach(editor, corner);
    await expect.poll(async () => (await editor.groups()).length).toBe(2);
  }
  /** That and any other change of tiles has turned the crop off. */
  const turnOn = (page: Page) => page.getByRole('checkbox', { name: 'Crop' }).click();
  const countIn = async (editor: EditorPage) => (await stripsOf(editor)).length;

  test('the square stays, with an empty corner that a click takes away', async ({ editor, page }) => {
    await editor.open('festival');
    const before = await dashedLine(editor);
    await detachCorner(editor);
    const single = at(await editor.groups(), 1);
    await click(editor, shifted(at(single, 0).middle, { x: 10, y: 15 }));
    await page.keyboard.press('Delete');
    expect(await editor.groups()).toHaveLength(1);
    await turnOn(page);
    // Breaking a tile off has moved both parts a little apart.
    const square = await dashedLine(editor);
    const moved = { x: at(square, 0).x - at(before, 0).x, y: at(square, 0).y - at(before, 0).y };
    expect(
      isSame(
        square,
        before.map((corner) => shifted(corner, moved)),
      ),
    ).toBe(true);
    await switchTo(page, 'Strips');
    await expect.poll(() => countIn(editor)).toBe(49);

    await switchTo(page, 'Tiles');
    await editor.button('Change crop').click();
    await cropColumn(page).waitFor();
    const corners = await cropOutline(editor);
    const empty = corners.reduce((a, b) => (b.x + b.y > a.x + a.y ? b : a));
    await point(editor, empty);
    expect(isSame(await dots(editor, 'remove'), [empty])).toBe(true);
    await click(editor, empty);
    expect(
      isSame(
        await cropOutline(editor),
        corners.filter((corner) => corner !== empty),
      ),
    ).toBe(true);
    await expect(numberOf(page, 'Strips')).toHaveText(/^40 of /);
    await switchTo(page, 'Strips');
    await expect.poll(() => countIn(editor)).toBe(40);
  });

  test('all strips are as before once a detached tile is back', async ({ editor, page }) => {
    await editor.open('festival');
    const before = await saved(page);
    await detachCorner(editor);
    const [large, single] = await editor.groups();
    const loose = at(single ?? [], 0);
    // The edge that lies next to one of the others.
    const edges = (large ?? []).flatMap((tile) => tile.edges);
    const nearest = (edge: Place) => edges.reduce((a, b) => (far(b, edge) < far(a, edge) ? b : a));
    const edge = loose.edges.reduce((a, b) => (far(nearest(b), b) < far(nearest(a), a) ? b : a));
    const goal = nearest(edge);
    // Somewhere else first, because the two edges are nearly in one place.
    const away = { x: 60, y: 90 };
    await editor.drag(
      shifted(loose.middle, { x: 5, y: 20 }),
      shifted(loose.middle, { x: 5 + away.x, y: 20 + away.y }),
    );
    await click(editor, shifted(edge, away));
    await click(editor, goal);
    await expect.poll(async () => (await editor.groups()).length).toBe(1);
    await turnOn(page);
    expect(
      lengthsOf(await saved(page))
        .map((strip) => strip.flat().length)
        .sort(),
    ).toEqual(
      lengthsOf(before)
        .map((strip) => strip.flat().length)
        .sort(),
    );
  });

  test('a new tile outside shows only its edges once the crop is on again', async ({ editor, page }) => {
    await editor.open('festival');
    const square = await dashedLine(editor);
    const tiles = (await editor.groups()).flat();
    const edge = tiles.flatMap((tile) => tile.edges).reduce((a, b) => (b.x > a.x ? b : a));
    // From the card, held by an edge.
    const card = editor.palette.getByRole('button', { name: /^Dodecagon/ });
    const held = at((await drawnOn(card)).edges, 0);
    await editor.drag(held, edge);
    const more = (await editor.groups()).flat();
    expect(more).toHaveLength(tiles.length + 1);
    const added = more.reduce((a, b) => (b.middle.x > a.middle.x ? b : a));
    expect(added.middle.x).toBeGreaterThan(edge.x);
    const strands = at(await editor.strands(), more.indexOf(added)).flat();
    const inside = strands.reduce((a, b) => (far(b, added.middle) < far(a, added.middle) ? b : a));
    await point(editor, { x: 5, y: 400 });
    expect(await colorAt(editor, inside)).not.toBe('rgb(255, 255, 255)');
    await turnOn(page);
    expect(isSame(await dashedLine(editor), square)).toBe(true);
    await point(editor, { x: 5, y: 400 });
    expect(await colorAt(editor, inside)).toBe('rgb(255, 255, 255)');
  });
});

test.describe('several groups', () => {
  const TWO = savedText(
    design(
      [SQUARE],
      place(SQUARE, 0, 0),
      place(SQUARE, 200, 0),
      place(SQUARE, 200, 100),
      place(SQUARE, 100, 200),
    ),
  );

  test('the tool is about the selected one, and a click goes on with another', async ({ editor, page }) => {
    await editor.openText(TWO);
    const [one, other] = [await editor.tile(0), await editor.tile(1)];
    await click(editor, other.middle);
    await openCropTool(editor);
    for (const vertex of other.vertices.slice(0, 3)) await click(editor, vertex);
    expect(isSame(await cropOutline(editor), other.vertices.slice(0, 3))).toBe(true);
    const inHand = () =>
      editor.canvas
        .locator('[data-group]')
        .filter({ has: page.locator('[data-crop-outline]') })
        .getAttribute('data-group');
    const before = await inHand();
    // A click there picks nothing, but takes that group in hand. Under the pointer, it isn't pale any more.
    const pale = editor.canvas.locator('[data-crop-pale]');
    await point(editor, { x: 5, y: 400 });
    await expect(pale).toHaveCount(4);
    await point(editor, one.middle);
    await expect(pale).toHaveCount(3);
    await click(editor, one.middle);
    expect(await inHand()).not.toBe(before);
    expect(await cropOutline(editor)).toEqual([]);
    for (const vertex of one.vertices.slice(0, 3)) await click(editor, vertex);
    await editor.button('Done').click();
    expect(await dashedLine(editor)).toHaveLength(6);
  });
});

test.describe('a group with edges that were joined without moving tiles', () => {
  /** Two of its edges are linked, and it has a crop from an earlier version. */
  function linked(isOn: boolean): string {
    const festival = read(corpusText('gallery/festival'));
    const index = indexDesign(festival);
    const group = at(festival.groups, 0);
    const [a, b] = freeEdges(index, index.tiles(group.id)).map(({ ref }) => ref);
    if (!a || !b || !group.crop) throw new Error('No such edges');
    return savedText({
      ...festival,
      groups: [{ ...group, crop: { ...group.crop, isOn } }],
      links: [{ a, b }],
    });
  }

  test('can’t be cropped, and says why', async ({ editor, page }) => {
    await editor.openText(linked(false));
    await openCropTool(editor);
    const why = page.getByText(/joined without moving tiles, so it can’t be cropped\. Break them first\./);
    await expect(why.first()).toBeVisible();
    await expect(editor.button('Default: through the outer centers')).toBeHidden();
    const { middle } = await editor.tile(0);
    await click(editor, middle);
    await expect(editor.button('Undo')).toHaveAttribute('aria-disabled', 'true');
    await cropColumn(page).getByRole('checkbox', { name: 'Crop' }).click();
    await expect(editor.notice).toContainText('can’t be cropped');
    await expect(cropColumn(page).getByRole('checkbox', { name: 'Crop' })).not.toBeChecked();
  });

  test('gets rid of a crop that it has from an earlier version', async ({ editor, page }) => {
    await editor.openText(linked(true));
    await expect(page.getByText('Outside the dashed line')).toBeVisible();
    await openCropTool(editor);
    await editor.button('Remove crop').click();
    await editor.button('Done').click();
    expect(await dashedLine(editor)).toEqual([]);
    await expect(page.getByText('Outside the dashed line')).toBeHidden();
  });
});

test('all of it works with the keyboard', async ({ editor, page }) => {
  await editor.open('festival');
  const corners = await dashedLine(editor);
  await editor.button('Crop').focus();
  await page.keyboard.press('Enter');
  await expect(editor.canvas).toBeFocused();
  await expect(page.locator('p[aria-hidden]').getByText(/^G goes to a place/)).toBeVisible();
  await expect(editor.canvas).toHaveAccessibleDescription(/G goes to a place for a corner of the crop/);
  // The corners of the crop come first.
  await page.keyboard.press('g');
  const [held] = await dots(editor, 'held');
  if (!held) throw new Error('Nothing is held');
  expect(corners.some((corner) => far(corner, held) < 0.5)).toBe(true);
  await expect(page.getByText('Corner of the crop, 1 of ')).toBeAttached();
  await page.keyboard.press('Backspace');
  expect(await cropOutline(editor)).toHaveLength(3);
  await expect(page.getByText('Crop with 3 corners')).toBeAttached();
  // It can be picked again, and so can the places around it.
  expect(isSame(await nextOutline(editor), corners)).toBe(true);
  await page.keyboard.press('Enter');
  expect(isSame(await cropOutline(editor), corners)).toBe(true);
  // Outwards, where there is more to take in.
  const middle = {
    x: (at(corners, 0).x + at(corners, 2).x) / 2,
    y: (at(corners, 0).y + at(corners, 2).y) / 2,
  };
  await page.keyboard.press(held.x < middle.x ? 'ArrowLeft' : 'ArrowRight');
  const [next] = await dots(editor, 'next');
  if (!next) throw new Error('Nothing is there');
  expect(Math.abs(next.x - middle.x)).toBeGreaterThan(Math.abs(held.x - middle.x) + 1);
  await page.keyboard.press('Enter');
  expect(isSame(await dots(editor, 'corner'), corners)).toBe(false);
  // First from the place, and then from the tool.
  await page.keyboard.press('Escape');
  expect(await dots(editor, 'held')).toEqual([]);
  await expect(cropColumn(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(editor.palette).toBeVisible();
});

test('a crop that is off comes back with the switch or a change', async ({ editor, page }) => {
  await editor.open('festival');
  await page.getByRole('checkbox', { name: 'Crop' }).click();
  await editor.button('Change crop').click();
  const crop = cropColumn(page).getByRole('checkbox', { name: 'Crop' });
  const pale = editor.canvas.locator('[data-crop-pale]');
  await expect(crop).not.toBeChecked();
  await expect(pale).toHaveCount(0);
  const corners = await cropOutline(editor);
  expect(corners).toHaveLength(4);
  await crop.click();
  await expect(pale).toHaveCount(1);
  await crop.click();
  await click(editor, at(corners, 0));
  await expect(crop).toBeChecked();
  expect(await cropOutline(editor)).toHaveLength(3);
});

test('a group that is turned is cropped where the pointer is', async ({ editor }) => {
  const turned = design([SQUARE], place(SQUARE, 0, 0, 30), place(SQUARE, 300, 0));
  await editor.openText(savedText(turned));
  const { vertices, middle, edges } = await editor.tile(0);
  await click(editor, middle);
  await openCropTool(editor);
  const corners = [at(vertices, 0), at(edges, 1), middle];
  for (const corner of corners) await click(editor, corner);
  expect(isSame(await cropOutline(editor), corners)).toBe(true);
});

test('of corners that are close to each other, the nearest one reacts', async ({ editor, page }) => {
  await editor.open('whirlpool');
  await openCropTool(editor);
  for (let i = 0; i < 7; i++) await page.keyboard.press('-');
  const corners = await cropOutline(editor);
  const gaps = corners.flatMap((one) =>
    corners.filter((other) => other !== one).map((other) => far(one, other)),
  );
  expect(Math.min(...gaps)).toBeLessThan(10);
  for (const corner of corners) {
    await point(editor, corner);
    expect(isSame(await dots(editor, 'remove'), [corner])).toBe(true);
  }
});

test('if a crop leaves no strips, Strips says that it is the crop', async ({ editor, page }) => {
  await editor.openText(savedText(design([SQUARE], place(SQUARE, 0, 0))));
  await openCropTool(editor);
  const { vertices, edges } = await editor.tile(0);
  // A corner of the tile that no strand runs through.
  for (const spot of [at(vertices, 1), at(edges, 0), at(edges, 1)]) await click(editor, spot);
  await expect(numberOf(page, 'Strips')).toHaveText(/^0 of /);
  await expect(numberOf(page, 'Finished piece')).toHaveText('–');
  await switchTo(page, 'Strips');
  await expect(page.getByText('due to the crop. Turn it off in Tiles.')).toBeVisible();
  await switchTo(page, 'Tiles');
  await page.getByRole('checkbox', { name: 'Crop' }).click();
  await switchTo(page, 'Strips');
  await expect.poll(async () => (await stripsOf(editor)).length).toBeGreaterThan(0);
});

test.describe('with a finger', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Only Chromium has fingers for tests');
  test.use({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });

  test('a tap picks a point, a second one takes it away, and a corner can be dragged', async ({
    editor,
    page,
  }) => {
    await editor.open('festival');
    await editor.button('Crop').tap();
    await editor.button('Remove crop').tap();
    await expect(page.getByText('Pick three points or more')).toBeVisible();
    const tiles = (await editor.groups()).flat();
    const pickOf = (score: (place: Place) => number) =>
      tiles.reduce((a, b) => (score(b.middle) > score(a.middle) ? b : a)).middle;
    const corners = [
      pickOf(({ x, y }) => -x - y),
      pickOf(({ x, y }) => x - y),
      pickOf(({ x, y }) => x + y),
      pickOf(({ x, y }) => y - x),
    ];
    for (const { x, y } of corners) await page.touchscreen.tap(x, y);
    expect(isSame(await cropOutline(editor), corners)).toBe(true);

    const [first, second] = [at(corners, 0), at(corners, 1)];
    // Not as the second half of a double tap.
    await page.waitForTimeout(600);
    await page.touchscreen.tap(first.x, first.y);
    expect(isSame(await cropOutline(editor), corners.slice(1))).toBe(true);
    await page.touchscreen.tap(first.x, first.y);
    expect(isSame(await cropOutline(editor), corners.slice(1))).toBe(true);

    const inside = pickOf(({ x, y }) => -Math.abs(x - second.x + 60) - Math.abs(y - second.y - 60));
    await editor.touch([{ from: second, to: inside }]);
    expect(isSame(await cropOutline(editor), [...corners.slice(2), inside])).toBe(true);
  });
});
