// "Adjust lines" as people use it: with the mouse, a finger or the keyboard, also without a connection.
import { defined } from '../../src/core/brand.ts';
import { cropOf } from '../../src/core/crop/crop.ts';
import { contains } from '../../src/core/geometry/polygon.ts';
import { apply, invert } from '../../src/core/geometry/space.ts';
import type { Design } from '../../src/core/model/design.ts';
import { allTiles, indexDesign } from '../../src/core/model/designIndex.ts';
import { shapeEdges } from '../../src/core/model/shape.ts';
import { isDrawn } from '../../src/core/model/tile.ts';
import { withMotifs } from '../../src/core/optimize/adjust.ts';
import type { SegmentRef } from '../../src/core/optimize/constraint.ts';
import { linesOf } from '../../src/core/optimize/lines.ts';
import { wishesIn } from '../../src/core/optimize/relation.ts';
import { placeOf } from '../../src/editor/adjusting/spots.ts';
import { openCorpus } from '../support/compare.ts';
import { LegacyDesign, type RecordedRun } from '../support/optimize.ts';
import { corpusText, recordedScenario } from '../support/recordings.ts';
import { openSaved, savedText } from '../support/savedFile.ts';
import { LinesTool } from './support/linesTool.ts';
import { arrivalOf } from './support/scripts.ts';
import { expect, test } from './support/test.ts';

const video = recordedScenario<{
  readonly design: string;
  readonly runs: readonly Omit<RecordedRun, 'name' | 'design'>[];
}>('optimize-video');
const LEGACY = new LegacyDesign(corpusText(video.design));
const EXAMPLE = LEGACY.design;
/** In one line, an angle of 60 degrees, and parallel. Together they can be met. */
const [IN_ONE_LINE, ANGLE, PARALLEL] = [0, 1].flatMap((at) => {
  const { design, relations } = LEGACY.task(defined(video.runs[at], 'run').constraints);
  return wishesIn(design, relations).map(({ wish }) => wish.segments);
});

/** Lines of the first copy of a tile. */
function linesIn(design: Design, at: number): readonly SegmentRef[] {
  const def = defined(design.palette[at], 'definition');
  const tile = defined(
    allTiles(indexDesign(design)).find((placed) => placed.def.id === def.id),
    'tile',
  );
  if (!isDrawn(def)) throw new Error('A tile with a motif was expected');
  return linesOf(def).map(({ strand, from, to }) => ({ strand: { tile: tile.id, strand }, from, to }));
}

async function pickAll(tool: LinesTool, design: Design, lines: readonly SegmentRef[] = []): Promise<void> {
  for (const line of lines) await tool.pick(design, line);
}

test('several relations are set first, one press works out all of them, and one undo takes that back', async ({
  editor,
}) => {
  await editor.openText(corpusText(video.design));
  const before = await editor.strandPaths();
  const tool = new LinesTool(editor);
  await tool.open();
  await pickAll(tool, EXAMPLE, IN_ONE_LINE);
  await tool.offer('In one line').click();
  await pickAll(tool, EXAMPLE, ANGLE);
  await tool.column.getByRole('button', { name: 'More' }).click();
  await tool.offer('Angle of').click();
  const angle = tool.row(2).getByRole('textbox', { name: 'Angle of' });
  await expect(angle).toBeFocused();
  await angle.fill('60');
  await angle.press('Enter');
  await pickAll(tool, EXAMPLE, PARALLEL);
  await tool.offer('Parallel').click();
  // Nothing has moved, and there is nothing to undo or to save.
  await expect(tool.list.getByRole('listitem')).toHaveCount(3);
  await expect(tool.row(2)).toContainText('8.10° off');
  expect(await editor.strandPaths()).toEqual(before);
  await expect(editor.button('Undo')).toHaveAttribute('aria-disabled', 'true');
  await expect(editor.page.getByText('Not saved')).toBeHidden();

  await tool.run();
  for (const number of [1, 2, 3]) await expect(tool.row(number)).toContainText(/Met, was .* off/);
  await expect(tool.list).toContainText('All of them are met.');
  const after = await editor.strandPaths();
  expect(after).not.toEqual(before);
  // All copies of a tile have the same motif.
  expect(new Set(after.map(({ path }) => path)).size).toBe(EXAMPLE.palette.length);
  await expect(editor.canvas.locator('[data-before]')).toBeAttached();

  await editor.button('Undo').click();
  expect(await editor.strandPaths()).toEqual(before);
  await expect(editor.button('Undo')).toHaveAttribute('aria-disabled', 'true');
  await expect(tool.row(2)).toContainText('8.10° off');
  await expect(editor.canvas.locator('[data-before]')).not.toBeAttached();
  await editor.button('Redo').click();
  expect(await editor.strandPaths()).toEqual(after);
});

test('another list leaves alone what the one before has done', async ({ editor }) => {
  const { design } = openCorpus('gallery/girih_ii');
  await editor.open('girih_ii');
  const tool = new LinesTool(editor);
  await tool.open();
  const lengthOf = async (line: SegmentRef | undefined, length: string, row: number) => {
    await tool.pick(design, defined(line, 'line'));
    await tool.offer('Length of').click();
    await tool.row(row).getByRole('textbox').fill(length);
  };
  const sidesOf = (at: number) => shapeEdges(defined(design.palette[at], 'definition').shape).length;
  const pathOf = async (sides: number) =>
    (await editor.strandPaths()).find((tile) => tile.sides === sides)?.path;
  const [first, second] = [sidesOf(0), sidesOf(1)];
  const before = await pathOf(first);
  await lengthOf(linesIn(design, 0)[0], '40', 1);
  await tool.run();
  const after = await pathOf(first);
  expect(after).not.toBe(before);
  await tool.rowButton(1).click();
  await tool.row(1).getByRole('button', { name: 'Remove' }).click();
  await expect(editor.notice).toContainText('The lines stay as they are');
  const other = await pathOf(second);
  await lengthOf(linesIn(design, 1)[0], '20', 1);
  await tool.run();
  expect(await pathOf(second)).not.toBe(other);
  expect(await pathOf(first)).toBe(after);
});

test('a relation can be brought back, and the keyboard goes on where it was', async ({ editor, page }) => {
  await editor.openText(corpusText(video.design));
  const tool = new LinesTool(editor);
  await tool.open();
  const kinds = ['In one line', 'Equally long', 'Parallel'];
  for (const [i, lines] of [IN_ONE_LINE, ANGLE, PARALLEL].entries()) {
    await pickAll(tool, EXAMPLE, lines);
    await tool.offer(kinds[i] ?? '').click();
  }
  const remove = async (number: number) => {
    await tool.rowButton(number).focus();
    await page.keyboard.press('Enter');
    await tool.row(number).getByRole('button', { name: 'Remove' }).focus();
    await page.keyboard.press('Enter');
  };
  // To the next row, then to what comes after the list, and to the canvas once that is empty.
  await remove(2);
  await expect(tool.rowButton(2)).toBeFocused();
  await expect(tool.row(2)).toContainText('Parallel');
  await editor.notice.getByRole('button', { name: 'Bring it back' }).click();
  await expect(tool.row(2)).toContainText('Equally long');
  await expect(tool.list.getByRole('listitem')).toHaveCount(3);
  await remove(3);
  await expect(tool.adjust).toBeFocused();
  await remove(1);
  await remove(1);
  await expect(tool.list).toBeHidden();
  await expect(editor.canvas).toBeFocused();
});

test('Escape in a message closes only that', async ({ editor, page }) => {
  await editor.openText(corpusText(video.design));
  const tool = new LinesTool(editor);
  await tool.open();
  await pickAll(tool, EXAMPLE, IN_ONE_LINE);
  await tool.offer('In one line').click();
  await tool.rowButton(1).click();
  await tool.row(1).getByRole('button', { name: 'Remove' }).click();
  const offer = editor.notice.getByRole('button', { name: 'Bring it back' });
  await offer.focus();
  await page.keyboard.press('Escape');
  await expect(offer).toBeHidden();
  await expect(tool.column).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(tool.column).toBeHidden();
});

test('the list stays while the design is open, also when the motif of a line is gone for a while', async ({
  editor,
  page,
}) => {
  await editor.openText(corpusText(video.design));
  const tool = new LinesTool(editor);
  await tool.open();
  await pickAll(tool, EXAMPLE, IN_ONE_LINE);
  await tool.offer('In one line').click();
  await tool.run();
  await expect(tool.row(1)).toContainText('Met');
  await editor.button('Strips').click();
  await editor.button('Tiles').click();
  await editor.pencil(0).click();
  const panel = page.getByRole('complementary');
  await panel.getByRole('radio', { name: 'No motif' }).click();
  await panel.getByRole('button', { name: 'Apply' }).click();
  await tool.open();
  await expect(tool.row(1)).toContainText('Its line is gone');
  await expect(tool.adjust).toHaveAttribute('aria-disabled', 'true');
  await editor.button('Undo').click();
  await expect(tool.row(1)).toContainText('Met');
});

test('what isn’t possible stays in its place, in gray and with the reason', async ({ editor }) => {
  await editor.openText(corpusText(video.design));
  const tool = new LinesTool(editor);
  await tool.open();
  const names = () =>
    tool.column.getByRole('list').first().getByRole('button').locator('span:first-child').allTextContents();
  await pickAll(tool, EXAMPLE, ANGLE);
  await expect(tool.offer('Cross in the middle')).toHaveAttribute('aria-disabled', 'false');
  const crossing = await names();
  await editor.page.keyboard.press('Escape');
  await pickAll(tool, EXAMPLE, IN_ONE_LINE);
  await expect(tool.offer('Cross in the middle')).toHaveAttribute('aria-disabled', 'true');
  await expect(tool.offer('Cross in the middle')).toContainText('They don’t cross');
  expect(await names()).toEqual(crossing);
  await tool.offer('Cross in the middle').click({ force: true });
  await expect(tool.list).toBeHidden();
});

test('pointing at a line marks what else would move, in every copy', async ({ editor }) => {
  await editor.openText(corpusText(video.design));
  const tool = new LinesTool(editor);
  await tool.open();
  const marks = editor.canvas.locator('use[href="#moved-lines"]');
  const [first, second] = defined(PARALLEL, 'lines');
  const copiesOf = (line: SegmentRef | undefined) => {
    const index = indexDesign(EXAMPLE);
    const { def } = index.tile(defined(line, 'line').strand.tile);
    return allTiles(index).filter((tile) => tile.def.id === def.id).length;
  };
  await tool.point(EXAMPLE, defined(second, 'line'));
  await expect(marks).toHaveCount(copiesOf(second));
  expect(copiesOf(second)).toBe(4);
  await tool.point(EXAMPLE, defined(first, 'line'));
  await expect(marks).toHaveCount(copiesOf(first));
});

test('what a crop has cut off can’t be picked, and its copies inside can', async ({ editor }) => {
  const { design } = openCorpus('gallery/festival');
  await editor.open('festival');
  const tool = new LinesTool(editor);
  await tool.open();
  const index = indexDesign(design);
  const { group } = defined(allTiles(index)[0], 'tile');
  const crop = defined(cropOf(group), 'crop');
  const isInside = (line: SegmentRef) =>
    placeOf(index, line).every((end) => contains(crop, apply(invert(group.toCanvas), end)));
  const isOutside = (line: SegmentRef) =>
    placeOf(index, line).every((end) => !contains(crop, apply(invert(group.toCanvas), end)));
  const lines = allTiles(index).flatMap(({ id, def }) =>
    isDrawn(def)
      ? linesOf(def).map(({ strand, from, to }) => ({ strand: { tile: id, strand }, from, to }))
      : [],
  );
  const cutOff = defined(lines.find(isOutside), 'line outside');
  await tool.pick(design, cutOff);
  await expect(tool.offer('Length of')).toBeHidden();
  await tool.pick(design, defined(lines.find(isInside), 'line inside'));
  await expect(tool.offer('Length of')).toBeVisible();
});

test('the end of a picked line jumps from crossing to crossing, and Escape puts it back', async ({
  editor,
  page,
}) => {
  await editor.openText(corpusText(video.design));
  const tool = new LinesTool(editor);
  await tool.open();
  const line = defined(
    linesIn(EXAMPLE, 0).find(({ from, to }) => to - from > 2),
    'line',
  );
  const length = () => tool.offer('Length of').innerText();
  await tool.pick(EXAMPLE, line);
  const whole = await length();
  await tool.dragEnd(EXAMPLE, line, line.from + 1, () => page.keyboard.press('Escape'));
  expect(await length()).toBe(whole);
  await tool.dragEnd(EXAMPLE, line, line.from + 1);
  const short = await length();
  expect(short).not.toBe(whole);
  // The view has stayed where it was.
  await tool.dragEnd(EXAMPLE, { ...line, to: line.from + 1 }, line.to);
  expect(await length()).toBe(whole);
});

test('a result that leaves inferred tiles empty is there anyway, with a message that shows where', async ({
  editor,
}) => {
  const { design: drawn } = openCorpus('gallery/girih_ii');
  const inferred = defined(drawn.palette[1], 'definition').id;
  const text = savedText(withMotifs(drawn, [{ def: inferred, motif: { kind: 'infer' } }]));
  const design = openSaved(text);
  await editor.openText(text);
  const tool = new LinesTool(editor);
  await tool.open();
  await tool.pick(design, defined(linesIn(design, 0)[0], 'line'));
  await tool.offer('Length of').click();
  await tool.row(1).getByRole('textbox').fill('60');
  await tool.run();
  await expect(tool.row(1)).toContainText('Met');
  await expect(tool.list).toContainText('30 inferred tiles are empty now');
  const broken = editor.canvas.locator('[data-broken]');
  await tool.list.getByRole('button', { name: 'Show where' }).click();
  const [marked, canvas] = [await broken.boundingBox(), await editor.canvasBox()];
  expect(marked?.x).toBeGreaterThan(canvas.x);
  expect(marked?.width).toBeLessThan(canvas.width);
  await editor.button('Undo').click();
  await expect(broken).not.toBeAttached();
});

test('a line of an inferred tile can’t be picked, and a click on it says why', async ({ editor, page }) => {
  const { design: drawn } = openCorpus('gallery/girih_ii');
  const inferred = defined(drawn.palette[1], 'definition').id;
  await editor.openText(savedText(withMotifs(drawn, [{ def: inferred, motif: { kind: 'infer' } }])));
  const tiles = (await editor.groups()).flat();
  const at = tiles.findIndex(({ vertices }) => vertices.length === 5);
  await new LinesTool(editor).open();
  const [from, to] = defined((await editor.strands())[at]?.[0], 'strand');
  if (!from || !to) throw new Error('A strand with corners was expected');
  await page.mouse.click((from.x + to.x) / 2, (from.y + to.y) / 2);
  await expect(editor.notice).toContainText('This line continues the one in the next tile');
  await expect(page.getByText(/^Pick two lines/)).toBeVisible();
});

test('weights appear once relations contradict each other, and the larger one wins', async ({ editor }) => {
  const { design } = openCorpus('gallery/girih_ii');
  await editor.open('girih_ii');
  const tool = new LinesTool(editor);
  await tool.open();
  const line = defined(linesIn(design, 0)[0], 'line');
  for (const [i, length] of ['40', '60'].entries()) {
    await tool.pick(design, line);
    await tool.offer('Length of').click();
    await tool
      .row(i + 1)
      .getByRole('textbox')
      .fill(length);
  }
  const weight = tool.row(2).getByRole('textbox', { name: 'Weight of 2' });
  await expect(weight).toBeHidden();
  await tool.run();
  await expect(tool.list).toContainText('Not all of them are met');
  await weight.fill('4');
  // The result was for another list.
  await expect(tool.list).toContainText('All 2 are worked out together');
  await tool.run();
  await expect(tool.row(2)).toContainText('Met');
  await expect(tool.row(1)).toContainText('20.0 px off');
});

test.describe('a run that takes long', () => {
  const NAME = 'gallery/whirlpool';
  /** Lines of one tile that should be much too short and much too long. That takes seconds, and can't be met. */
  async function setUp(tool: LinesTool): Promise<void> {
    const { design } = openCorpus(NAME);
    const longest = design.palette.map((def) => (isDrawn(def) ? linesOf(def).length : 0));
    const lines = linesIn(design, longest.indexOf(Math.max(...longest))).slice(0, 4);
    await tool.open();
    for (const [i, line] of lines.entries()) {
      await tool.pick(design, line);
      await tool.offer('Length of').click();
      await tool
        .row(i + 1)
        .getByRole('textbox')
        .fill(i % 2 ? '200' : '1');
    }
  }

  test('leaves the page usable, and Stop changes nothing, also without a connection', async ({
    editor,
    page,
    context,
  }) => {
    test.slow();
    editor.mayMissFiles = true;
    const allIsThere = arrivalOf(page, 'AdjustColumn', 'AdjustMarks');
    await editor.openText(corpusText(NAME));
    await allIsThere();
    const tool = new LinesTool(editor);
    await setUp(tool);
    await context.setOffline(true);
    const before = await editor.strandPaths();
    // Twice, because the second one needs a new worker.
    for (let time = 0; time < 2; time++) {
      await tool.adjust.click();
      await expect(tool.stop).toBeVisible();
      await expect(tool.list).toContainText(/Still looking for a better place, \d+ tries/);
      const longest = page.evaluate(longestGap, 600);
      const { middle } = await editor.canvasBox();
      const zoom = await editor.zoom();
      await editor.drag(middle, { x: middle.x + 90, y: middle.y + 40 });
      await editor.button('Zoom out').click();
      expect(await editor.zoom()).toBeLessThan(zoom);
      // A frozen page would have no frame at all for these 600 ms. On a busy computer, up to 215 ms were measured.
      expect(await longest).toBeLessThan(400);
      await tool.stop.click();
      await expect(tool.list).toContainText('Stopped, so the lines stay as they are.');
      await expect(tool.adjust).toBeVisible();
      await editor.button('Zoom in').click();
    }
    expect(await editor.strandPaths()).toEqual(before);
    await expect(editor.button('Undo')).toHaveAttribute('aria-disabled', 'true');
    // And it still works to the end.
    await tool.run();
    await expect(tool.row(1)).toContainText(/px off → .* px off/);
  });

  test('ends when someone leaves, and says so', async ({ editor }) => {
    await editor.openText(corpusText(NAME));
    const tool = new LinesTool(editor);
    await setUp(tool);
    const before = await editor.strandPaths();
    await tool.adjust.click();
    await expect(tool.stop).toBeVisible();
    await editor.button('Done').click();
    await expect(editor.notice).toContainText('The lines weren’t adjusted');
    await editor.page.waitForTimeout(500);
    expect(await editor.strandPaths()).toEqual(before);
  });
});

test('all of it works with the keyboard', async ({ editor, page }) => {
  await editor.openText(corpusText(video.design));
  const { keyboard } = page;
  await editor.button('Adjust lines').focus();
  await keyboard.press('Enter');
  await expect(editor.canvas).toBeFocused();
  const tool = new LinesTool(editor);
  await expect(page.locator('p[aria-hidden]').getByText(/^G goes to a line/)).toBeVisible();
  await keyboard.press('g');
  await keyboard.press('Enter');
  await expect(tool.offer('Length of')).toBeVisible();
  await keyboard.press('ArrowRight');
  await keyboard.press('Enter');
  // The first that is possible, and Tab goes on to the others.
  await expect(tool.offer('In one line')).toBeFocused();
  await keyboard.press('Tab');
  await expect(tool.offer('Parallel')).toBeFocused();
  await keyboard.press('Enter');
  await expect(tool.row(1)).toContainText('Parallel');
  await expect(editor.canvas).toBeFocused();
  // The next line, a little shorter, and longer again.
  await keyboard.press('g');
  await keyboard.press('Enter');
  const length = () => tool.offer('Length of').innerText();
  const whole = await length();
  await keyboard.press('e');
  const lengths = new Set<string>();
  for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) {
    await keyboard.press(key);
    lengths.add(await length());
  }
  expect(lengths.size).toBeGreaterThan(1);
  expect(lengths).toContain(whole);
  await keyboard.press('Escape');
  await expect(tool.offer('Length of')).toBeHidden();
  // Back into the list, where a row says which points there are.
  await tool.rowButton(1).focus();
  await keyboard.press('Enter');
  const points = editor.canvas.locator('[data-point]');
  const moving = () => editor.canvas.locator('[data-point=moves]').count();
  await expect(points.first()).toBeAttached();
  await editor.canvas.focus();
  await keyboard.press('e');
  const before = await moving();
  await keyboard.press('Enter');
  expect(await moving()).not.toBe(before);
  await keyboard.press('Enter');
  expect(await moving()).toBe(before);
  await tool.adjust.focus();
  await keyboard.press('Enter');
  await tool.isDone();
  await expect(tool.row(1)).toContainText('Met');
  await keyboard.press('Control+z');
  await expect(tool.row(1)).not.toContainText('Met');
  // Lets go of the open relation first, and then leaves.
  await keyboard.press('Escape');
  await expect(tool.column).toBeVisible();
  await keyboard.press('Escape');
  await expect(editor.palette).toBeVisible();
});

test.describe('with a finger', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Only Chromium has fingers for tests');
  test.use({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });

  test('two taps pick the lines, a tap on a point changes it, and a drag makes a line shorter', async ({
    editor,
    page,
  }) => {
    await editor.openText(corpusText(video.design));
    const tool = new LinesTool(editor);
    await tool.open();
    tool.usesFinger = true;
    await pickAll(tool, EXAMPLE, ANGLE);
    const [first] = defined(ANGLE, 'lines');
    const moving = editor.canvas.locator('[data-point=moves]');
    const count = await moving.count();
    await tool.tapEnd(EXAMPLE, defined(first, 'line'), 'from');
    await expect.poll(() => moving.count()).not.toBe(count);
    await tool.offer('Equally long').tap();
    await expect(tool.row(1)).toBeInViewport();
    await pickAll(tool, EXAMPLE, IN_ONE_LINE);
    await tool.offer('In one line').tap();
    await tool.adjust.tap();
    await tool.isDone();
    await expect(tool.list.getByText('All of them are met.')).toBeInViewport();
    for (const button of await tool.column.getByRole('button').all()) {
      const box = await button.boundingBox();
      if (box) expect(box.height).toBeGreaterThanOrEqual(44);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  });
});

/** ms. The longest time between two frames. */
function longestGap(during: number): Promise<number> {
  return new Promise((done) => {
    const start = performance.now();
    let last = start;
    let longest = 0;
    const next = () => {
      const now = performance.now();
      longest = Math.max(longest, now - last);
      last = now;
      if (now - start < during) requestAnimationFrame(next);
      else done(longest);
    };
    requestAnimationFrame(next);
  });
}
