import type { Page } from '@playwright/test';
import { DECAGON, designText, place, SQUARE } from './support/designs.ts';
import type { EditorPage, Place } from './support/editorPage.ts';
import { expect, test } from './support/test.ts';
import { at, card, drawnOn, far, shifted } from './support/tileParts.ts';

test.use({ hasMotion: true });

/** The corners of each tile in the window, for each group that is drawn. */
type Drawn = readonly (readonly (readonly Place[])[])[];
interface Frame {
  readonly at: number;
  readonly groups: Drawn;
  readonly joins: number;
}
declare global {
  interface Window {
    filmed: Frame[];
  }
}

const APART = designText([SQUARE, DECAGON], place(SQUARE, 0, 0, 20), place(DECAGON, 260, 40, 7));

/** Notes in every frame what is drawn, from now on. */
const film = (page: Page) =>
  page.evaluate(() => {
    window.filmed = [];
    const cornersIn = (path: SVGPathElement) => {
      const toWindow = path.getScreenCTM() ?? new DOMMatrix();
      const outlines = (path.getAttribute('d') ?? '').split('Z').filter(Boolean);
      return outlines.map((outline) =>
        [...outline.matchAll(/[ML](\S+?) ([^ML]+)/g)].map(([, x, y]) => {
          const place = new DOMPoint(Number(x), Number(y)).matrixTransform(toWindow);
          return { x: place.x, y: place.y };
        }),
      );
    };
    const note = (now: number) => {
      const groups = [...document.querySelectorAll<SVGGElement>('[data-group]')].map((group) =>
        [...group.querySelectorAll<SVGPathElement>('path[id^="tiles-"]')].flatMap(cornersIn),
      );
      const green = [...document.querySelectorAll('.stroke-edge-joined path:first-child')];
      const joins = green.reduce(
        (sum, path) => sum + (path.getAttribute('d') ?? '').split('M').length - 1,
        0,
      );
      window.filmed.push({ at: now, groups, joins });
      if (window.filmed.length < 400) requestAnimationFrame(note);
    };
    requestAnimationFrame(note);
  });

const middleOf = (corners: readonly Place[]): Place => ({
  x: corners.reduce((sum, { x }) => sum + x, 0) / corners.length,
  y: corners.reduce((sum, { y }) => sum + y, 0) / corners.length,
});
/** Where a tile with this many sides was in each frame. */
const pathOf = (frames: readonly Frame[], sides: number): readonly (readonly Place[])[] =>
  frames.map(({ groups }) =>
    at(
      groups.flat().filter((corners) => corners.length === sides),
      0,
    ),
  );

async function filmed(page: Page): Promise<readonly Frame[]> {
  await page.waitForTimeout(600);
  return page.evaluate(() => window.filmed);
}

/** From the first frame that is different to the last one. */
function moving(path: readonly (readonly Place[])[]): { readonly from: number; readonly to: number } {
  const isSame = (a: readonly Place[], b: readonly Place[]) => far(at(a, 0), at(b, 0)) < 0.01;
  const goal = at(path, -1);
  return {
    from: path.findIndex((corners) => !isSame(corners, at(path, 0))),
    to: path.findIndex((corners) => isSame(corners, goal)),
  };
}

/** A solid piece that gets nearer to its goal in many small steps, and is there after about a quarter of a second. */
function expectSmooth(frames: readonly Frame[], path: readonly (readonly Place[])[]): void {
  const { from, to } = moving(path);
  expect(from).toBeGreaterThan(0);
  expect(to - from).toBeGreaterThan(4);
  const time = at(frames, to).at - at(frames, from).at;
  expect(time).toBeGreaterThan(150);
  expect(time).toBeLessThan(450);
  const [first, goal] = [at(path, 0), at(path, -1)];
  const side = far(at(first, 0), at(first, 1));
  const all = far(middleOf(first), middleOf(goal));
  let left = all;
  for (const corners of path.slice(from, to + 1)) {
    for (let i = 1; i < corners.length; i++)
      expect(far(at(corners, i - 1), at(corners, i))).toBeCloseTo(side, 1);
    const now = far(middleOf(corners), middleOf(goal));
    expect(now).toBeLessThan(left + 0.5);
    // No jump: that would be more than half of the way at once.
    expect(left - now).toBeLessThan(all / 2);
    left = now;
  }
}

const groupsOf = async (editor: EditorPage) => (await editor.groups()).length;

test('a click on two edges turns and moves the first group to the second one', async ({ editor, page }) => {
  await editor.openText(APART);
  const [square, decagon] = [await editor.tile(0), await editor.tile(1)];
  await page.mouse.click(at(square.edges, 1).x, at(square.edges, 1).y);
  await film(page);
  await page.mouse.click(at(decagon.edges, 5).x, at(decagon.edges, 5).y);
  // The design doesn't wait for that.
  await expect(editor.button('Undo')).toBeEnabled({ timeout: 100 });
  const frames = await filmed(page);
  expectSmooth(frames, pathOf(frames, 4));
  for (const corners of pathOf(frames, 10)) expect(far(middleOf(corners), decagon.middle)).toBeLessThan(0.05);
  // The edge is green once the tile is there.
  const { to } = moving(pathOf(frames, 4));
  expect(new Set(frames.slice(0, to - 1).map(({ joins }) => joins))).toEqual(new Set([0]));
  expect(at(frames, -1).joins).toBe(1);
  expect(await groupsOf(editor)).toBe(1);
});

test('a tile that is dragged to an edge goes there from where it is let go', async ({ editor, page }) => {
  await editor.openText(APART);
  const [square, decagon] = [await editor.tile(0), await editor.tile(1)];
  const near = shifted(at(decagon.edges, 5), { x: -9, y: 9 });
  await editor.drag(at(square.edges, 1), near, { meanwhile: () => film(page) });
  const frames = await filmed(page);
  const path = pathOf(frames, 4);
  expectSmooth(frames, path);
  // It never goes back to where the drag began.
  for (const corners of path) expect(far(middleOf(corners), square.middle)).toBeGreaterThan(100);
  await editor.button('Undo').click();
  expect(far((await editor.tileWith(4)).middle, square.middle)).toBeLessThan(0.01);
});

test('a group that a button or a key turns goes there in the same time, and stays selected', async ({
  editor,
  page,
}) => {
  await editor.openText(APART);
  const { middle, vertices } = await editor.tile(0);
  await page.mouse.click(middle.x, middle.y);
  const angleOf = (corners: readonly Place[]) => {
    const { x, y } = at(corners, 0);
    return Math.atan2(y - middle.y, x - middle.x);
  };
  const start = angleOf(vertices);
  await film(page);
  await editor.button('Turn right').click();
  await expect(editor.button('Undo')).toBeEnabled({ timeout: 100 });
  await expect(editor.canvas.locator('[data-group] .stroke-accent').first()).toBeAttached({ timeout: 100 });
  const frames = await filmed(page);
  const path = pathOf(frames, 4);
  const { from, to } = moving(path);
  expect(to - from).toBeGreaterThan(4);
  const time = at(frames, to).at - at(frames, from).at;
  expect(time).toBeGreaterThan(150);
  expect(time).toBeLessThan(450);
  let before = 0;
  for (const corners of path) {
    // Around its middle, and only one way.
    expect(far(middleOf(corners), middle)).toBeLessThan(0.05);
    const turned = angleOf(corners) - start;
    expect(turned).toBeGreaterThan(before - 1e-3);
    before = turned;
  }
  expect(before).toBeCloseTo(Math.PI / 12, 3);

  // Quick repeats don't pile up, and it is where the design has it at the end.
  for (let i = 0; i < 5; i++) await page.keyboard.press('Shift+R');
  await page.waitForTimeout(400);
  // It has come to the front, so it isn't the first one any more.
  const now = (await editor.tileWith(4)).vertices;
  expect(angleOf(now) - start).toBeCloseTo((-4 * Math.PI) / 12, 3);
});

test('a tile from the palette does the same', async ({ editor, page }) => {
  await editor.openText(designText([SQUARE, DECAGON], place(DECAGON, 0, 0, 7)));
  const target = at((await editor.tile(0)).edges, 3);
  const from = at((await drawnOn(card(editor, 'Square'))).edges, 2);
  const by = { x: 9, y: 9 };
  await editor.drag(from, shifted(target, by), { meanwhile: () => film(page) });
  const frames = await filmed(page);
  // It isn't on the canvas before.
  const path = pathOf(
    frames.filter(({ groups }) => groups.flat().some((corners) => corners.length === 4)),
    4,
  );
  const goal = middleOf(at(path, -1));
  const away = path.map((corners) => far(middleOf(corners), goal));
  expect(at(away, 0)).toBeGreaterThan(5);
  expect(path.findIndex((corners) => far(middleOf(corners), goal) < 0.01)).toBeGreaterThan(4);
  expect(await groupsOf(editor)).toBe(1);
});

test('breaking pushes both parts away from each other by the same distance', async ({ editor, page }) => {
  await editor.openText(APART);
  const [square, decagon] = [await editor.tile(0), await editor.tile(1)];
  const edge = at(decagon.edges, 5);
  await page.mouse.click(at(square.edges, 1).x, at(square.edges, 1).y);
  await page.mouse.click(edge.x, edge.y);
  await page.waitForTimeout(500);
  await page.mouse.move(decagon.middle.x, decagon.middle.y);
  await page.mouse.move(edge.x, edge.y);
  await film(page);
  await page.mouse.click(edge.x, edge.y);
  const frames = await filmed(page);
  const moves = [4, 10].map((sides) => {
    const path = pathOf(frames, sides);
    expectSmooth(frames, path);
    const [start, end] = [middleOf(at(path, 0)), middleOf(at(path, -1))];
    return { x: end.x - start.x, y: end.y - start.y };
  });
  const [one, other] = [at(moves, 0), at(moves, 1)];
  expect(Math.hypot(one.x, one.y)).toBeGreaterThan(5);
  expect(one.x).toBeCloseTo(-other.x, 1);
  expect(one.y).toBeCloseTo(-other.y, 1);
});

test('whatever someone does on the way, everything is at its place right after it', async ({
  editor,
  page,
}) => {
  await editor.openText(APART);
  const [square, decagon] = [await editor.tile(0), await editor.tile(1)];
  const join = async () => {
    await page.mouse.click(at(square.edges, 1).x, at(square.edges, 1).y);
    await page.mouse.click(at(decagon.edges, 5).x, at(decagon.edges, 5).y);
  };
  await join();
  await page.keyboard.press('Control+z');
  expect(far((await editor.tileWith(4)).middle, square.middle)).toBeLessThan(0.01);
  expect(await groupsOf(editor)).toBe(2);
  await page.waitForTimeout(400);
  expect(far((await editor.tileWith(4)).middle, square.middle)).toBeLessThan(0.01);

  await join();
  // Picks up both, although the square is still on its way.
  const to = shifted(decagon.middle, { x: 60, y: 50 });
  await editor.drag(decagon.middle, to);
  expect(await groupsOf(editor)).toBe(1);
  expect(far((await editor.tileWith(10)).middle, to)).toBeLessThan(1);
  await page.waitForTimeout(400);
  expect(far((await editor.tileWith(10)).middle, to)).toBeLessThan(1);
});
