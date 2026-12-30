// What is gray, blue and lifted in 3D. In Strips, the same list is about the color to paint with.
import { ColorList } from './support/colorList.ts';
import type { EditorPage } from './support/editorPage.ts';
import { changeIn, openPaper, paperPicture, type Spot, spotIn, test } from './support/paper.ts';
import { switchTo } from './support/strips.ts';
import { expect } from './support/test.ts';

// Large pictures take long to compare.
test.use({ viewport: { width: 1000, height: 700 } });

/** The hues of the paint in "festival_colored", and of the blue that strips without paint get while something is about them. */
const HUES = { Red: 4, Purple: 291, Yellow: 54, Orange: 36 } as const;
const BLUE = 218;
type Paint = keyof typeof HUES;
/** Less than this part of the canvas isn't there: px at the edges of others can be any mixture. */
const FEW = 0.0008;

/** Which colors can be seen, once everything stands still. */
async function colorful(editor: EditorPage): Promise<readonly Paint[]> {
  const picture = await paperPicture(editor);
  const names: Paint[] = ['Red', 'Purple', 'Yellow', 'Orange'];
  return names.filter((name) => spotIn(picture, HUES[name]).share > FEW);
}
const spotOf = async (editor: EditorPage, hue: number): Promise<Spot> =>
  spotIn(await paperPicture(editor), hue);
/** The numbers of the strips that an open color has in the list. */
const stripsOf = async (list: ColorList, color: string): Promise<readonly number[]> =>
  (await list.listed()).flatMap(([name, ...strips]) => (name === color ? strips : []));
const ALL: readonly Paint[] = ['Red', 'Purple', 'Yellow', 'Orange'];
/** px further up on the screen, where something is lifted to at least. */
const LIFTED = 6;

test('pointing at a color or a strip makes all others gray, and nothing moves', async ({ editor }) => {
  const list = new ColorList(editor);
  await openPaper(editor, 'festival_colored');
  await list.moveAway();
  expect(await colorful(editor)).toEqual(ALL);
  const before = await spotOf(editor, HUES.Red);

  await list.brush('Red').hover();
  expect(await colorful(editor)).toEqual(['Red']);
  const pointed = await spotOf(editor, HUES.Red);
  expect(Math.abs(pointed.y - before.y)).toBeLessThan(3);
  await expect(list.brush('Red')).toHaveAttribute('aria-pressed', 'false');

  await list.caret('Red').click();
  const [strip = 0] = await stripsOf(list, 'Red');
  await list.row(strip).hover();
  expect(await colorful(editor)).toEqual(['Red']);
  expect((await spotOf(editor, HUES.Red)).share).toBeLessThan(pointed.share * 0.8);
  await list.moveAway();
  expect(await colorful(editor)).toEqual(ALL);
});

test('a click lifts a color, another one lifts that instead, and a second one or Escape puts it back', async ({
  editor,
  page,
}) => {
  const list = new ColorList(editor);
  await openPaper(editor, 'festival_colored');
  await list.moveAway();
  const [red, purple] = [await spotOf(editor, HUES.Red), await spotOf(editor, HUES.Purple)];

  await list.brush('Red').click();
  await expect(list.brush('Red')).toHaveAttribute('aria-pressed', 'true');
  await list.moveAway();
  expect(await colorful(editor)).toEqual(['Red']);
  expect((await spotOf(editor, HUES.Red)).y).toBeLessThan(red.y - LIFTED);

  // What is pointed at has its color too, but stays where it is.
  await list.brush('Purple').hover();
  expect(await colorful(editor)).toEqual(['Red', 'Purple']);
  await list.brush('Purple').click();
  await list.moveAway();
  expect(await colorful(editor)).toEqual(['Purple']);
  expect((await spotOf(editor, HUES.Purple)).y).toBeLessThan(purple.y - LIFTED);
  await expect(list.brush('Red')).toHaveAttribute('aria-pressed', 'false');

  await list.brush('Purple').click();
  await expect(list.brush('Purple')).toHaveAttribute('aria-pressed', 'false');
  await list.moveAway();
  expect(await colorful(editor)).toEqual(ALL);
  expect(Math.abs((await spotOf(editor, HUES.Purple)).y - purple.y)).toBeLessThan(1);

  await list.brush('Red').click();
  await page.keyboard.press('Escape');
  await expect(list.brush('Red')).toHaveAttribute('aria-pressed', 'false');
  await expect(editor.button('Undo')).toBeDisabled();
});

test('a strip is lifted by a click too, and the arrow keys go on to the next one', async ({
  editor,
  page,
}) => {
  const list = new ColorList(editor);
  await openPaper(editor, 'festival_colored');
  await list.brush('Red').click();
  await list.caret('Red').click();
  const [first = 0, second = 0, third = 0] = await stripsOf(list, 'Red');
  await list.row(first).click();
  await expect(list.row(first)).toHaveAttribute('aria-pressed', 'true');
  await expect(list.brush('Red')).toHaveAttribute('aria-pressed', 'false');

  await page.keyboard.press('ArrowDown');
  await expect(list.row(second)).toBeFocused();
  await expect(list.row(second)).toHaveAttribute('aria-pressed', 'true');
  await expect(list.row(first)).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('ArrowDown');
  await expect(list.row(third)).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('ArrowUp');
  await expect(list.row(second)).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Enter');
  await expect(list.row(second)).toHaveAttribute('aria-pressed', 'false');

  // In Strips there is nothing to select.
  await switchTo(page, 'Strips');
  await list.row(first).click();
  await expect(list.row(first)).not.toHaveAttribute('aria-pressed');
});

test('each mode keeps its own: the color to paint with, and what is lifted', async ({ editor, page }) => {
  const list = new ColorList(editor);
  await openPaper(editor, 'festival_colored');
  // Nothing at first, although there always is a color to paint with.
  await expect(list.region.locator('[aria-pressed="true"]')).toHaveCount(0);
  await list.brush('Yellow').click();
  await switchTo(page, 'Strips');
  await expect(list.brush('Yellow')).toHaveAttribute('aria-pressed', 'false');
  await list.brush('Purple').click();
  // Escape is about 3D only there.
  await page.keyboard.press('Escape');
  await switchTo(page, 'Tiles');
  await switchTo(page, '3D');
  await expect(list.brush('Yellow')).toHaveAttribute('aria-pressed', 'true');
  await expect(list.brush('Purple')).toHaveAttribute('aria-pressed', 'false');
  await list.moveAway();
  expect(await colorful(editor)).toEqual(['Yellow']);
  await switchTo(page, 'Strips');
  await expect(list.brush('Purple')).toHaveAttribute('aria-pressed', 'true');
});

test('a lifted color stays up when it is changed to another one', async ({ editor }) => {
  const list = new ColorList(editor);
  await openPaper(editor, 'festival_colored');
  await list.brush('Red').click();
  await list.pencil('Red').click();
  await list.choose('Green');
  await expect(list.brush('Green')).toHaveAttribute('aria-pressed', 'true');
});

test('the light of a new color is that of the design, and not of what was tried out before', async ({
  editor,
  page,
}) => {
  const list = new ColorList(editor);
  await openPaper(editor, 'festival_colored');
  await list.pencil('Red').click();
  // As a person does it: the canvas shows the color before the click.
  await list.swatch('Cyan').hover();
  const cyan = 187;
  // The picker has a bit of it, too.
  await expect.poll(async () => (await spotOf(editor, cyan)).share).toBeGreaterThan(0.03);
  await list.choose('Cyan');
  await list.moveAway();
  const chosen = await paperPicture(editor);
  // All of the light is made anew for that.
  await page.emulateMedia({ colorScheme: 'dark' });
  await paperPicture(editor);
  await page.emulateMedia({ colorScheme: 'light' });
  expect(changeIn(chosen, await paperPicture(editor))).toBeLessThan(0.001);
});

/** How many heights the strips of a color have until it is lifted. The graphics card gets them in the texture with their colors. */
async function stepsOfLifting(editor: EditorPage): Promise<number> {
  await editor.page.addInitScript(() => {
    const heights = new Set<number>();
    Object.assign(window, { heights });
    const own = WebGL2RenderingContext.prototype.texSubImage2D;
    WebGL2RenderingContext.prototype.texSubImage2D = function (...all: unknown[]) {
      const look = all.find((one) => one instanceof Float32Array);
      // Each strip has eight numbers, and the fourth is how far it is lifted.
      if (look) heights.add(Math.max(...look.filter((_, i) => i % 8 === 3)));
      Reflect.apply(own, this, all);
    };
  });
  await openPaper(editor, 'festival_colored');
  await paperPicture(editor);
  await new ColorList(editor).brush('Red').click();
  await paperPicture(editor);
  return editor.page.evaluate(() => {
    const heights: unknown = Reflect.get(window, 'heights');
    return heights instanceof Set ? [...heights].filter((height) => height > 0).length : 0;
  });
}
test.describe('with motion', () => {
  test.use({ hasMotion: true });

  test('strips rise step by step', async ({ editor }) => {
    expect(await stepsOfLifting(editor)).toBeGreaterThan(5);
  });
});
test('strips are up at once with reduced motion', async ({ editor }) => {
  expect(await stepsOfLifting(editor)).toBe(1);
});

test('there is no color to choose for painting, and nothing to lift without strips', async ({
  editor,
  page,
}) => {
  const list = new ColorList(editor);
  await openPaper(editor, 'festival_colored');
  await expect(list.takeOffAll).toBeVisible();
  await expect(list.otherColor).toBeHidden();
  const unpainted = page.getByRole('button', { name: 'Not painted, no strips' });
  await unpainted.click({ force: true });
  await expect(unpainted).toHaveAttribute('aria-pressed', 'false');
  await switchTo(page, 'Strips');
  await expect(list.otherColor).toBeVisible();
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`strips without paint are blue while something is about them in ${colorScheme} mode`, async ({
    editor,
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    const list = new ColorList(editor);
    await openPaper(editor, 'festival');
    await list.moveAway();
    expect((await spotOf(editor, BLUE)).share).toBe(0);
    await list.caret('Not painted').click();
    await list.row(1).hover();
    const { share } = await spotOf(editor, BLUE);
    expect(share).toBeGreaterThan(FEW);
    await list.row(1).click();
    await list.moveAway();
    expect((await spotOf(editor, BLUE)).share).toBeGreaterThan(FEW);
    await editor.page.keyboard.press('Escape');
    // The keyboard is still on it.
    await editor.canvas.focus();
    expect((await spotOf(editor, BLUE)).share).toBe(0);
  });
}

test('how to lift something is said until someone does it', async ({ editor }) => {
  const list = new ColorList(editor);
  await openPaper(editor, 'festival_colored');
  const hint = editor.page.getByText('Select a color or strip in the list to lift it up.');
  await expect(hint).toBeVisible();
  await list.brush('Red').click();
  await expect(hint).toBeHidden();
  await list.brush('Red').click();
  await expect(list.brush('Red')).toHaveAttribute('aria-pressed', 'false');
  await expect(hint).toBeHidden();
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 375, height: 667 } });

  test('it is said above the list, which doesn’t move under the finger that lifts something', async ({
    editor,
    page,
  }) => {
    const list = new ColorList(editor);
    await openPaper(editor, 'festival_colored');
    const hint = list.region.getByText('Select a color or strip to lift it up.');
    await expect(hint).toBeVisible();
    const before = await list.brush('Red').boundingBox();
    await list.brush('Red').click();
    await expect(list.brush('Red')).toHaveAttribute('aria-pressed', 'true');
    await expect(hint).toBeVisible();
    expect(await list.brush('Red').boundingBox()).toEqual(before);
    await switchTo(page, 'Strips');
    await switchTo(page, '3D');
    await expect(list.brush('Red')).toBeVisible();
    await expect(hint).toBeHidden();
  });
});
