import type { Locator } from '@playwright/test';
import type { Place } from './support/editorPage.ts';
import { MotifPanel } from './support/motifPanel.ts';
import { expect, test } from './support/test.ts';

/** Places in the palettes. The first two have two patterns each. */
const KALEIDOSCOPE_DODECAGON = 3;
const BRIMSTONE_TRIANGLE = 2;
const STRATA_DODECAGON = 2;
const GIRIH_RHOMBUS = 2;

const middleOf = async (locator: Locator): Promise<Place> => {
  const box = await locator.boundingBox();
  if (!box) throw new Error('It isn’t on the screen');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};
const near = (a: Place, b: Place) => Math.hypot(a.x - b.x, a.y - b.y) < 1.5;

test('dragging a control point moves all its copies on the canvas while it is dragged', async ({
  editor,
}) => {
  await editor.open('strata');
  const panel = new MotifPanel(editor);
  const before = await panel.strands(STRATA_DODECAGON);
  await panel.open(STRATA_DODECAGON);
  const point = panel.slider('Control handle 1');
  const from = await middleOf(point);
  const to = { x: from.x + 14, y: from.y - 20 };
  await editor.drag(from, to, {
    meanwhile: async () => {
      await expect.poll(() => panel.strands(STRATA_DODECAGON)).not.toEqual(before);
      const moved = await panel.strands(STRATA_DODECAGON);
      // All 12 strands bend elsewhere now.
      expect(moved).toHaveLength(12);
      moved.forEach((strand, i) => {
        expect(strand[1]).not.toEqual(before[i]?.[1]);
      });
    },
  });
  expect(near(await middleOf(point), to)).toBe(true);
  await editor.button('Undo').click();
  expect(near(await middleOf(point), from)).toBe(true);
  await expect.poll(() => panel.strands(STRATA_DODECAGON)).toEqual(before);
  await expect(editor.button('Undo')).toBeDisabled();
});

test('Escape puts a control point back that is being dragged, and nothing else', async ({ editor, page }) => {
  // Its places aren't round numbers, so putting it back by hand wouldn't be exact.
  await editor.open('fireworks');
  const panel = new MotifPanel(editor);
  const tile = 0;
  const before = await panel.strands(tile);
  await panel.open(tile);
  const point = panel.slider('Control handle 1');
  const from = await middleOf(point);
  await editor.drag(
    from,
    { x: from.x + 40, y: from.y },
    {
      meanwhile: async () => {
        expect(near(await middleOf(point), from)).toBe(false);
        // Only Escape works during a drag.
        await page.keyboard.press('Shift+ArrowUp');
        await page.keyboard.press('Escape');
      },
    },
  );
  expect(near(await middleOf(point), from)).toBe(true);
  await expect.poll(() => panel.strands(tile)).toEqual(before);
  await expect(panel.region).toBeVisible();
  await expect(editor.button('Undo')).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(panel.region).toBeHidden();
  await expect(editor.notice).toBeHidden();
});

test('a control point follows the smallest move, and a drag is one step even if the hand rests', async ({
  editor,
  page,
}) => {
  await page.clock.install();
  await editor.open('strata');
  const panel = new MotifPanel(editor);
  await panel.open(STRATA_DODECAGON);
  const point = panel.slider('Control handle 1');
  const from = await middleOf(point);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 1, from.y);
  await expect.poll(async () => (await middleOf(point)).x - from.x).toBeCloseTo(1, 1);
  await page.clock.fastForward(5000);
  await page.mouse.move(from.x + 20, from.y);
  await page.clock.fastForward(5000);
  // Over the motifs, of which none is tried out meanwhile.
  await page.mouse.move(from.x + 20, (await middleOf(panel.motif('Hankin rays'))).y);
  await expect(panel.region.locator('[data-tried]')).toHaveCount(0);
  await page.mouse.up();
  expect(near(await middleOf(point), from)).toBe(false);
  await editor.button('Undo').click();
  await expect.poll(async () => near(await middleOf(point), from)).toBe(true);
  await expect(editor.button('Undo')).toBeDisabled();
});

test('a control point can’t be dragged out of sight', async ({ editor }) => {
  await editor.open('strata');
  const panel = new MotifPanel(editor);
  await panel.open(STRATA_DODECAGON);
  const point = panel.slider('Control handle 2');
  await editor.drag(await middleOf(point), { x: 300, y: 300 });
  const [box, at] = [await panel.drawing.boundingBox(), await middleOf(point)];
  expect(at.x).toBeGreaterThan(box?.x ?? Infinity);
  expect(at.y).toBeGreaterThan(box?.y ?? Infinity);
});

test('control points move with the arrow keys', async ({ editor, page }) => {
  await editor.open('strata');
  const panel = new MotifPanel(editor);
  await panel.open(STRATA_DODECAGON);
  const point = panel.slider('Control handle 1');
  const from = await middleOf(point);
  await point.focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+ArrowUp');
  const up = await middleOf(point);
  expect(up.x).toBeCloseTo(from.x, 0);
  // 20 px on the tile, at whatever size the drawing has.
  expect(from.y - up.y).toBeGreaterThan(20);
  await page.keyboard.press('ArrowRight');
  expect((await middleOf(point)).x - up.x).toBeGreaterThan(0.4);
  await expect(point).toHaveAttribute(
    'aria-valuetext',
    /^-?\d\.\d\d along the edge, \d\.\d\d into the tile$/,
  );
});

test('the number of control points changes, and new ones are spread out', async ({ editor }) => {
  await editor.open('girih_ii');
  const panel = new MotifPanel(editor);
  await panel.open(0);
  await panel.motif('Custom').click();
  const points = panel.region.getByRole('slider', { name: /^Control handle \d/ });
  await expect(points).toHaveCount(1);
  await panel.type('Control handles', 4);
  await expect(points).toHaveCount(4);
  const places = await Promise.all((await points.all()).map(middleOf));
  for (const [i, place] of places.entries()) {
    for (const other of places.slice(i + 1)) expect(near(place, other)).toBe(false);
  }
  await panel.slider('Control handles').focus();
  await panel.slider('Control handles').press('Home');
  await expect(points).toHaveCount(0);
  // Straight from edge to edge.
  await expect
    .poll(async () => (await panel.strands(0)).map((strand) => strand.length))
    .toEqual(Array(10).fill(2));
});

test('symmetry decides how a strand goes on after its control points', async ({ editor }) => {
  await editor.open('strata');
  const panel = new MotifPanel(editor);
  await panel.open(STRATA_DODECAGON);
  const corners = async () => (await panel.strands(STRATA_DODECAGON))[0]?.length;
  await expect(panel.region.getByRole('radio', { name: 'Mirror symmetry by extending rays' })).toBeChecked();
  expect(await corners()).toBe(5);
  await panel.region.getByRole('radio', { name: 'Mirror symmetry by truncating rays' }).click();
  await expect.poll(corners).toBe(6);
  await panel.region.getByRole('radio', { name: 'Not mirrored' }).click();
  await expect.poll(corners).toBe(4);
});

test('Custom and a pattern that is added start inside a tile that isn’t regular too', async ({ editor }) => {
  await editor.open('girih_ii');
  const panel = new MotifPanel(editor);
  await panel.open(GIRIH_RHOMBUS);
  await panel.motif('Custom').click();
  await expect.poll(async () => (await panel.strands(GIRIH_RHOMBUS)).length).toBe(4);
  await expect(panel.apply).toBeEnabled();
  await panel.region.getByRole('button', { name: 'Add' }).click();
  await expect.poll(async () => (await panel.strands(GIRIH_RHOMBUS)).length).toBe(5);
  await expect(panel.apply).toBeEnabled();
  await expect(panel.region).not.toContainText('red strands');
});

test('blue is only what can be grabbed or is being chosen', async ({ editor }) => {
  await editor.open('strata');
  const panel = new MotifPanel(editor);
  await panel.open(STRATA_DODECAGON);
  const strands = (look: string) => panel.drawing.locator(`[data-strands=${look}]`);
  const starts = panel.drawing.locator('[data-starts]');
  // With a single pattern, there is nothing to select.
  await expect(strands('plain')).toHaveAttribute('d', /^M/);
  await expect(strands('selected')).toHaveAttribute('d', '');
  await expect(starts).toHaveCount(0);
  await panel.section('Edges').click();
  await expect(starts).toHaveAttribute('d', /^M/);
  await panel.section('Edges').click();
  await expect(starts).toHaveCount(0);
});

test.describe('several patterns', () => {
  test('are selected one at a time or together, and stand out in the drawing', async ({ editor, page }) => {
    await editor.open('kaleidoscope');
    const panel = new MotifPanel(editor);
    await panel.open(KALEIDOSCOPE_DODECAGON);
    const count = async (look: string) => {
      const path = await panel.drawing.locator(`[data-strands=${look}]`).getAttribute('d');
      return (path?.match(/M/g) ?? []).length;
    };
    const [first, second] = [editor.button('Pattern 1 12 strands'), editor.button('Pattern 2 12 strands')];
    await expect(first).toHaveAttribute('aria-pressed', 'true');
    expect([await count('selected'), await count('plain')]).toEqual([12, 12]);
    await expect(panel.slider('Control handle 1 of pattern 1')).toBeVisible();
    await expect(panel.slider('Control handle 1 of pattern 2')).toBeHidden();

    await second.click();
    await expect(first).toHaveAttribute('aria-pressed', 'false');
    await expect(panel.slider('Control handle 1 of pattern 2')).toBeVisible();

    await panel.region.getByRole('checkbox', { name: 'Change pattern 1 too' }).check();
    expect([await count('selected'), await count('plain')]).toEqual([24, 0]);
    await panel.region.getByRole('checkbox', { name: 'Change pattern 2 too' }).uncheck();
    // The last one stays selected.
    await panel.region.getByRole('checkbox', { name: 'Change pattern 1 too' }).click();
    await expect(first).toHaveAttribute('aria-pressed', 'true');

    // The square corners near the edge belong to the second pattern.
    const others = panel.drawing.locator('[data-strands=plain]');
    const onStrand = await others.evaluate((path) => {
      if (!(path instanceof SVGPathElement)) throw new Error('Not a path');
      const toWindow = path.getScreenCTM();
      if (!toWindow) throw new Error('Not in the drawing');
      const { x, y } = path.getPointAtLength(12).matrixTransform(toWindow);
      return { x, y };
    });
    await page.mouse.click(onStrand.x, onStrand.y);
    await expect(second).toHaveAttribute('aria-pressed', 'true');
    await expect(first).toHaveAttribute('aria-pressed', 'false');
  });

  test('are changed together, where they differ that is shown, and the rest of them stays', async ({
    editor,
  }) => {
    await editor.open('brimstone');
    const panel = new MotifPanel(editor);
    await panel.open(BRIMSTONE_TRIANGLE);
    const symmetry = panel.region.getByRole('radiogroup', { name: 'Symmetry' });
    await expect(symmetry.getByRole('radio', { name: 'Mirror symmetry by extending rays' })).toBeChecked();
    await panel.region.getByRole('checkbox', { name: 'Change pattern 2 too' }).check();
    await expect(symmetry).toHaveAccessibleName('Symmetry (mixed)');
    for (const radio of await symmetry.getByRole('radio').all()) await expect(radio).not.toBeChecked();

    await panel.section('Offsets').click();
    await panel.type('Start offset', 0.2);
    await expect(symmetry).toHaveAccessibleName('Symmetry (mixed)');
    await panel.region.getByRole('checkbox', { name: 'Change pattern 2 too' }).uncheck();
    await expect(panel.field('Start offset')).toHaveValue('0.2');
    await panel.type('Start offset', -0.1);
    await panel.region.getByRole('checkbox', { name: 'Change pattern 2 too' }).check();
    await expect(panel.field('Start offset')).toHaveValue('');
    await expect(panel.field('Start offset')).toHaveAttribute('placeholder', 'Mixed');
    await expect(panel.slider('Start offset')).toHaveAttribute('aria-valuetext', 'Mixed');
    await panel.section('Offsets').click();
    await expect(panel.section('Offsets')).toContainText('Mixed');
    await panel.section('Offsets').click();
    await panel.slider('Start offset').press('End');
    await expect(panel.field('Start offset')).toHaveValue('0.5');
    await symmetry.getByRole('radio', { name: 'Not mirrored' }).click();
    await expect(symmetry).toHaveAccessibleName('Symmetry');
    await expect(symmetry.getByRole('radio', { name: 'Not mirrored' })).toBeChecked();
  });

  test('are added and deleted, down to none', async ({ editor }) => {
    await editor.open('girih_ii');
    const panel = new MotifPanel(editor);
    await panel.open(0);
    await panel.motif('Custom').click();
    const patterns = panel.region.getByRole('region', { name: 'Patterns' });
    const names = () => patterns.getByRole('button', { name: /^Pattern/ }).allTextContents();
    expect(await names()).toEqual(['Pattern 110 strands']);
    await patterns.getByRole('button', { name: 'Add' }).click();
    await patterns.getByRole('button', { name: 'Add' }).click();
    expect(await names()).toEqual(['Pattern 110 strands', 'Pattern 21 strand', 'Pattern 31 strand']);
    await expect(patterns.getByRole('button', { name: /^Pattern 3/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect.poll(async () => (await panel.strands(0)).length).toBe(12);

    await patterns.getByRole('checkbox', { name: 'Change pattern 2 too' }).check();
    await patterns.getByRole('button', { name: 'Delete' }).click();
    expect(await names()).toEqual(['Pattern 110 strands']);
    await patterns.getByRole('button', { name: 'Delete' }).click();
    expect(await names()).toEqual([]);
    await expect(patterns).toContainText('The tile is empty.');
    await expect.poll(() => panel.strands(0)).toEqual([]);
    await expect(patterns.getByRole('button', { name: 'Delete' })).toBeDisabled();
    await editor.button('Undo').click();
    await expect.poll(async () => (await panel.strands(0)).length).toBe(10);
    await expect(panel.field('Control handles')).toHaveValue('1');
    await editor.button('Undo').click();
    await expect.poll(async () => (await panel.strands(0)).length).toBe(12);
    await panel.apply.click();
    await expect(panel.region).toBeHidden();
    expect(await panel.strands(0)).toHaveLength(12);
  });
});

test.describe('the edges that a pattern connects', () => {
  test('follow a rule or a list, and going from one to the other changes nothing', async ({ editor }) => {
    await editor.open('strata');
    const panel = new MotifPanel(editor);
    const before = await panel.strands(STRATA_DODECAGON);
    await panel.open(STRATA_DODECAGON);
    await expect(panel.section('Edges')).toContainText('every edge, span 2');
    await expect(panel.drawing.locator('text')).toHaveCount(0);
    await panel.section('Edges').click();
    await expect(panel.drawing.locator('text')).toHaveCount(12);
    await panel.region.getByRole('radio', { name: 'From a list' }).click();
    await expect(panel.field('List of edges')).toHaveValue(/^\[\[0,2\],\[1,3\],.*\[11,1\]\]$/);
    expect(await panel.strands(STRATA_DODECAGON)).toEqual(before);
    await panel.region.getByRole('radio', { name: 'By a rule' }).click();
    await expect(panel.field('Span')).toHaveValue('2');
    await expect(panel.field('Interval')).toHaveValue('1');
    expect(await panel.strands(STRATA_DODECAGON)).toEqual(before);
    await panel.type('Interval', 3);
    await expect.poll(async () => (await panel.strands(STRATA_DODECAGON)).length).toBe(4);
    await panel.type('First edge', 1);
    await panel.section('Edges').click();
    await expect(panel.section('Edges')).toContainText('every 3rd edge, span 2');
  });

  test('follow a rule with any numbers that make sense for the tile, and no others', async ({ editor }) => {
    await editor.open('strata');
    const panel = new MotifPanel(editor);
    await panel.open(STRATA_DODECAGON);
    await panel.section('Edges').click();
    for (const [name, lowest, highest] of [
      ['Span', 1, 11],
      ['Interval', 1, 12],
      ['First edge', 0, 11],
    ] as const) {
      const field = panel.field(name);
      for (const [typed, taken] of [
        [lowest - 1, lowest],
        [highest, highest],
        [highest + 1, highest],
        [lowest, lowest],
      ] as const) {
        await panel.type(name, typed);
        await expect(field, `${typed} as ${name}`).toHaveValue(String(taken));
      }
      await panel.slider(name).press('End');
      await expect(field).toHaveValue(String(highest));
    }
  });

  test('a mistake in the list is explained at the field, and the drawing waits', async ({ editor }) => {
    await editor.open('strata');
    const panel = new MotifPanel(editor);
    await panel.open(STRATA_DODECAGON);
    await panel.section('Edges').click();
    await panel.region.getByRole('radio', { name: 'From a list' }).click();
    const list = panel.field('List of edges');
    await list.fill('[[0,3],[6,9,true]]');
    await expect.poll(async () => (await panel.strands(STRATA_DODECAGON)).length).toBe(2);
    await list.press('End');
    await list.press('Backspace');
    // Nobody is told about a mistake in the middle of typing.
    await expect(list).not.toHaveAttribute('aria-invalid', 'true');
    await expect(panel.region).toContainText('This list can’t be read. Write it like [[0,1],[2,3]].');
    await expect(list).toHaveAttribute('aria-invalid', 'true');
    expect(await panel.strands(STRATA_DODECAGON)).toHaveLength(2);

    await list.fill('[[0,3],[6]]');
    await list.blur();
    await expect(panel.region).toContainText('Entry 2 isn’t a pair of edges.');
    // Also from where the field can't be seen.
    await panel.section('Edges').click();
    await panel.apply.click();
    await expect(list).toBeFocused();
    await list.fill('[[0,3],[6,9]]');
    await expect(panel.region).not.toContainText('Entry 2');
    await panel.apply.click();
    await expect(panel.region).toBeHidden();
    expect(await panel.strands(STRATA_DODECAGON)).toHaveLength(2);
  });
});
