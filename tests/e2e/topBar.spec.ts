import { isKept, move, nameField } from './support/bar.ts';
import type { EditorPage } from './support/editorPage.ts';
import { expect, test } from './support/test.ts';

// The rules are under "The top bar" in docs/editor.md.

/** One of the tilings to start with, and longer than nearly all names that people gave their designs. */
const LONG_NAME = 'Nonagons and dodecagons';
/** px. At each step, just before the next one, and as wide as phones and iPads. */
const WIDTHS = [320, 390, 744, 767, 768, 820, 834, 1023, 1024, 1112, 1180, 1194, 1279, 1280, 1366, 1440];

/** What somebody can click in the bar, from left to right and then below it. */
const inBar = ({ page }: EditorPage): Promise<readonly string[]> =>
  page
    .getByRole('banner')
    .evaluate((bar) =>
      [...bar.querySelectorAll('button, a')]
        .filter((element) => element.checkVisibility())
        .map((element) => element.getAttribute('aria-label') ?? element.textContent.trim()),
    );

for (const [pointer, isTouch] of [
  ['a mouse', false],
  ['fingers', true],
] as const) {
  test.describe(`with ${pointer}`, () => {
    test.skip(
      ({ browserName }) => isTouch && browserName !== 'chromium',
      'Only Chromium has fingers for tests',
    );
    if (isTouch) test.use({ hasTouch: true, isMobile: true });

    test('the name has room, and stays where it is while changes are kept', async ({ editor, page }) => {
      await editor.open('girih_ii');
      const name = nameField(page);
      await name.fill(LONG_NAME);
      await name.press('Enter');
      const before = new Map<number, unknown>();
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 800 });
        before.set(width, await name.boundingBox());
      }
      await page.setViewportSize({ width: 1440, height: 900 });
      await move(editor, 60);
      await isKept(page);

      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 800 });
        expect(await name.boundingBox(), `the name at ${width} px`).toEqual(before.get(width));
        const isCut = await name.evaluate((field) => field.scrollWidth > field.clientWidth);
        if (width >= 768) expect(isCut, `whether it is cut off at ${width} px`).toBe(false);
        for (const shown of [
          'New',
          'Open',
          'Save',
          'Undo',
          'Redo',
          'Tiles',
          'Strips',
          '3D',
          'More options',
        ]) {
          await expect(editor.button(shown), `${shown} at ${width} px`).toBeInViewport({ ratio: 1 });
        }
        const status = page.getByRole('banner').getByText(/^Saved/);
        await expect(status, `the state at ${width} px`).toBeInViewport({ ratio: 1 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      }
    });

    test('icons without a name are equally far apart', async ({ editor, page }) => {
      await editor.open('girih_ii');
      for (const width of [390, 744, 768, 1023]) {
        await page.setViewportSize({ width, height: 800 });
        const middles: number[] = [];
        const { width: ofMenu } = (await editor.button('More options').boundingBox()) ?? {};
        for (const name of ['New', 'Open', 'Save', 'Undo', 'Redo']) {
          const box = await editor.button(name).boundingBox();
          if (!box) throw new Error(`${name} isn't there`);
          expect(box.width, `${name} at ${width} px`).toBe(ofMenu);
          middles.push(box.x + box.width / 2);
        }
        const [toOpen = 0, toSave = 0, toUndo = 0, toRedo = 0] = middles
          .slice(1)
          .map((x, i) => Math.round(x - (middles[i] ?? 0)));
        expect([toSave, toRedo], `at ${width} px`).toEqual([toOpen, toOpen]);
        // From 768 px on there is a line between the two groups.
        if (width < 768) expect(toUndo).toBe(toOpen);
        else expect(toUndo).toBeGreaterThan(toOpen);
      }
    });
  });
}

test('each step adds something, and the menu has the rest', async ({ editor, page }) => {
  await editor.open('girih_ii');
  const start = ['Sliceform Studio', 'New', 'Open', 'Save'];
  const middle = ['Undo', 'Redo', 'Tiles', 'Strips', '3D'];
  const pages = ['Gallery', 'Tutorial', 'Docs'];
  const narrow = [...start, ...middle, 'More options'];
  const medium = [...start, 'More ways to save', ...middle, 'More options'];
  const steps: readonly (readonly [number, readonly string[], readonly string[]])[] = [
    [767, [...start, 'Undo', 'Redo', 'More options', 'Tiles', 'Strips', '3D'], ['Save as', ...pages]],
    [768, narrow, ['Save as', ...pages]],
    [1023, narrow, ['Save as', ...pages]],
    [1024, medium, pages],
    [1279, medium, pages],
    [1280, [...start, 'More ways to save', ...middle, ...pages, 'More options'], []],
  ];
  for (const [width, inTheBar, inTheMenu] of steps) {
    await page.setViewportSize({ width, height: 1000 });
    expect(await inBar(editor), `in the bar at ${width} px`).toEqual(inTheBar);
    await editor.button('More options').click();
    await expect(page.getByRole('menuitem', { name: 'Clear the canvas' })).toBeVisible();
    for (const name of ['Save as', ...pages]) {
      const item = page.getByRole('menuitem', { name });
      await expect(item, `${name} at ${width} px`).toBeVisible({ visible: inTheMenu.includes(name) });
    }
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toBeHidden();
  }
});

test('a tooltip names what is only an icon, and doesn’t repeat what is there', async ({ editor, page }) => {
  await editor.open('girih_ii');
  const tooltip = (text: string) => page.locator('[data-base-ui-portal]').getByText(text, { exact: true });
  for (const [width, button, isShown] of [
    [1024, 'More ways to save', true],
    [1024, 'More options', true],
    [1024, 'New', false],
    [1023, 'New', true],
  ] as const) {
    await page.setViewportSize({ width, height: 768 });
    await page.mouse.move(600, 600);
    await expect(tooltip(button)).toHaveCount(0);
    await editor.button(button).hover();
    if (isShown) await expect(tooltip(button), `${button} at ${width} px`).toBeVisible();
    else {
      // Longer than the others take.
      await page.waitForTimeout(800);
      await expect(tooltip(button), `${button} at ${width} px`).toBeHidden();
    }
  }
});

test('a menu goes away with its button, as when a tablet is turned', async ({ editor, page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await editor.open('girih_ii');
  await editor.button('More ways to save').click();
  await expect(page.getByRole('menuitem', { name: 'Save as' })).toBeVisible();
  await page.setViewportSize({ width: 820, height: 1180 });
  await expect(editor.button('More ways to save')).toBeHidden();
  await expect(page.getByRole('menu')).toBeHidden();
  // Nothing is left that would take the next click.
  await editor.button('New').click();
  await expect(page.getByRole('dialog', { name: 'New design' })).toBeVisible();
});
