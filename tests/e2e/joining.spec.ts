import { edgeIndex, groupId, tileId } from '../../src/core/brand.ts';
import { dashedLine } from './support/crop.ts';
import { DECAGON, designText, place, RECTANGLE, SQUARE, squares, TRIANGLE } from './support/designs.ts';
import type { EditorPage, Place } from './support/editorPage.ts';
import { expect, test } from './support/test.ts';
import {
  ACCENT,
  at,
  beyond,
  card,
  detach,
  drawnOn,
  far,
  marks,
  middlesOf,
  moved,
  RED,
  shifted,
} from './support/tileParts.ts';

/** A square on the left and a turned decagon on the right, with room between them. */
const APART = designText([SQUARE, DECAGON], place(SQUARE, 0, 0, 20), place(DECAGON, 260, 40, 7));

const linkOf = (a: string, b: string) => ({
  kind: 'linkEdges' as const,
  link: { a: { tile: tileId(a), edge: edgeIndex(1, 4) }, b: { tile: tileId(b), edge: edgeIndex(3, 4) } },
});
/** The same, with an edge of each joined where they are. */
const LINKED = designText(
  [SQUARE, DECAGON],
  place(SQUARE, 0, 0, 20),
  place(DECAGON, 260, 40, 7),
  linkOf('made0', 'made2'),
);

const sizes = async (editor: EditorPage) => (await editor.groups()).map((tiles) => tiles.length);
const bar = (editor: EditorPage) => editor.page.getByRole('group', { name: 'Selection' });
/** How far the nearest pair of edges of two tiles is apart. */
async function gap(editor: EditorPage): Promise<number> {
  const [one, other] = at(await editor.groups(), 0);
  if (!one || !other) throw new Error('The tiles aren’t in one group');
  return Math.min(...one.edges.flatMap((a) => other.edges.map((b) => far(a, b))));
}

for (const [name, wheel] of [
  ['from far away', 900],
  ['at the zoom that shows all', 0],
  ['from close by', -300],
] as const) {
  test.describe(`${name}, two tiles are joined`, () => {
    test.beforeEach(async ({ editor, page }) => {
      await editor.openText(APART);
      const { x, y } = (await editor.bounds()).middle;
      await page.mouse.move(x, y);
      if (wheel) await page.mouse.wheel(0, wheel);
    });

    test('by a click on an edge of each', async ({ editor, page }) => {
      const [square, decagon] = [await editor.tile(0), await editor.tile(1)];
      await page.mouse.click(at(square.edges, 1).x, at(square.edges, 1).y);
      await expect(bar(editor)).toContainText('Pick one of the marked edges');
      await page.mouse.click(at(decagon.edges, 5).x, at(decagon.edges, 5).y);
      expect(await sizes(editor)).toEqual([2]);
      expect(await gap(editor)).toBeLessThan(0.01);
      // The one that was clicked first has moved to the other one.
      expect(far((await editor.tile(0, 0)).middle, decagon.middle)).toBeLessThan(0.01);
      await expect(bar(editor)).toBeEmpty();

      await editor.button('Undo').click();
      expect(moved(await editor.tileWith(4), square)).toBeLessThan(0.01);
      await expect(editor.button('Undo')).toBeDisabled();
    });

    test('by dragging an edge of one near an edge of the other', async ({ editor }) => {
      const [square, decagon] = [await editor.tile(0), await editor.tile(1)];
      const target = at(decagon.edges, 5);
      await editor.drag(at(square.edges, 1), shifted(target, { x: -6, y: 6 }), {
        meanwhile: async () => {
          // The edge to join and the one that is held.
          const picked = (await marks(editor)).filter(({ color }) => color === ACCENT);
          const [one, other] = picked.flatMap(({ edges }) => edges.map((edge) => far(edge, target))).sort();
          expect(one).toBeLessThan(0.01);
          // Firefox only knows whole pixels.
          expect(Math.abs((other ?? 0) - Math.hypot(6, 6))).toBeLessThan(1);
        },
      });
      expect(await sizes(editor)).toEqual([2]);
      expect(await gap(editor)).toBeLessThan(0.01);
      expect(far((await editor.tile(0, 0)).middle, decagon.middle)).toBeLessThan(0.01);
      await editor.button('Undo').click();
      expect(moved(await editor.tileWith(4), square)).toBeLessThan(0.01);
      await expect(editor.button('Undo')).toBeDisabled();
    });
  });
}

for (const [name, isPlanar, isSelected] of [
  ['', true, false],
  [' of a selected group', true, true],
  [' while joining moves no tiles', false, false],
] as const) {
  test(`dragging by an edge${name} marks no other edge of the same group`, async ({ editor, page }) => {
    await editor.openText(APART);
    if (!isPlanar) {
      await editor.button('More options').click();
      await page.getByRole('menuitemcheckbox', { name: 'Join edges without moving tiles' }).click();
      await page.keyboard.press('Escape');
    }
    const square = await editor.tile(0);
    if (isSelected) await page.mouse.click(square.middle.x, square.middle.y);
    // It comes to the front when it is pressed.
    const own = editor.canvas.locator('[data-group]').last();
    const outlines = () =>
      own
        .locator(':scope > use')
        .evaluateAll((all) => all.map((mark) => getComputedStyle(mark).stroke).filter((it) => it !== 'none'));
    const held = at(square.edges, 1);
    await editor.drag(held, shifted(held, { x: 40, y: 60 }), {
      meanwhile: async () => {
        const inOwn = await middlesOf(own.locator(':scope > path'));
        expect(inOwn).toHaveLength(1);
        expect(far(at(inOwn, 0), shifted(held, { x: 40, y: 60 }))).toBeLessThan(1);
        // Those of the decagon are, because they are as long.
        expect((await marks(editor)).flatMap(({ edges }) => edges)).toHaveLength(11);
        expect(await outlines()).toEqual([]);
      },
    });
    // That was about the edge, so what is selected is the same as before.
    if (isSelected) {
      await expect(bar(editor)).toContainText('Square');
      await expect.poll(outlines).toContain(ACCENT);
    } else {
      await expect(bar(editor)).toBeEmpty();
    }
  });
}

/** ms from letting go of the mouse until something turns red. The page measures it, because a busy computer asks too late. */
async function watchRed({ page }: EditorPage): Promise<() => Promise<number>> {
  await page.evaluate(() => {
    let since = 0;
    addEventListener(
      'pointerup',
      () => {
        since = performance.now();
        delete document.body.dataset.redAfter;
      },
      true,
    );
    new MutationObserver(() => {
      const isRed = document.querySelector('[data-canvas] .stroke-edge-break') !== null;
      if (isRed) document.body.dataset.redAfter ??= String(performance.now() - since);
    }).observe(document.body, { childList: true, subtree: true });
  });
  return () => page.evaluate(() => Number(document.body.dataset.redAfter));
}
/** Less than 500, because clocks in browsers are rounded. */
const QUIET = 490;

const isRed = async (editor: EditorPage) => (await marks(editor)).some(({ color }) => color === RED);

test.describe('a new join turns red under a mouse that nobody moves, and a click there breaks it', () => {
  for (const [name, join] of [
    [
      'after a click',
      async (editor: EditorPage, target: Place) => {
        const { x, y } = at((await editor.tileWith(4)).edges, 1);
        await editor.page.mouse.click(x, y);
        await editor.page.mouse.click(target.x, target.y);
      },
    ],
    [
      'after a drag',
      async (editor: EditorPage, target: Place) =>
        editor.drag(at((await editor.tileWith(4)).edges, 1), target),
    ],
    [
      'after a drag from the palette',
      async (editor: EditorPage, target: Place) =>
        editor.drag(at((await drawnOn(card(editor, 'Square'))).edges, 0), target),
    ],
  ] as const) {
    test(name, async ({ editor, page }) => {
      await editor.openText(APART);
      const tiles = (await editor.groups()).flat().length;
      const redAfter = await watchRed(editor);
      await join(editor, at((await editor.tileWith(10)).edges, 5));
      await expect.poll(async () => (await sizes(editor)).toSorted().at(-1)).toBe(2);
      const joined = (await editor.groups()).flat().length;
      expect(joined).toBe(name.includes('palette') ? tiles + 1 : tiles);
      await expect.poll(() => isRed(editor)).toBe(true);
      expect(await redAfter()).toBeGreaterThan(QUIET);
      await page.mouse.down();
      await page.mouse.up();
      await expect.poll(async () => Math.max(...(await sizes(editor)))).toBe(1);
      // Nothing was lost on the way.
      expect((await editor.groups()).flat()).toHaveLength(joined);
    });
  }

  test('or sooner, once the mouse has left it and come back', async ({ editor, page }) => {
    await editor.openText(APART);
    const [square, decagon] = [await editor.tile(0), await editor.tile(1)];
    const target = at(decagon.edges, 5);
    await page.mouse.click(at(square.edges, 1).x, at(square.edges, 1).y);
    await page.mouse.click(target.x, target.y);
    await page.mouse.move(decagon.middle.x, decagon.middle.y);
    await page.mouse.move(target.x, target.y);
    expect(await isRed(editor)).toBe(true);
    // Within the time of a double click, but what is red breaks.
    await page.mouse.down();
    await page.mouse.up();
    expect(await sizes(editor)).toEqual([1, 1]);
  });

  test('also if somebody has clicked there before it was red', async ({ editor, page }) => {
    await editor.openText(APART);
    const [square, decagon] = [await editor.tile(0), await editor.tile(1)];
    const target = at(decagon.edges, 5);
    await page.mouse.click(at(square.edges, 1).x, at(square.edges, 1).y);
    await page.mouse.click(target.x, target.y);
    // All in the page, so that the second click comes at once after the red.
    await editor.canvas.evaluate((canvas, { x, y }) => {
      const click = () => {
        for (const type of ['pointerdown', 'pointerup'])
          canvas.dispatchEvent(
            new PointerEvent(type, {
              bubbles: true,
              clientX: x,
              clientY: y,
              pointerId: 1,
              pointerType: 'mouse',
              buttons: type === 'pointerdown' ? 1 : 0,
            }),
          );
      };
      return new Promise<void>((resolve) => {
        new MutationObserver((_, observer) => {
          if (!canvas.querySelector('.stroke-edge-break')) return;
          observer.disconnect();
          click();
          resolve();
        }).observe(canvas, { childList: true, subtree: true });
        setTimeout(click, 200);
      });
    }, target);
    await expect.poll(() => sizes(editor)).toEqual([1, 1]);
  });
});

test('after undoing a join, a click in the same place picks the edge again', async ({ editor, page }) => {
  await editor.openText(APART);
  const [square, decagon] = [await editor.tile(0), await editor.tile(1)];
  const target = at(decagon.edges, 5);
  await page.mouse.click(at(square.edges, 1).x, at(square.edges, 1).y);
  await page.mouse.click(target.x, target.y);
  expect(await sizes(editor)).toEqual([2]);
  await page.keyboard.press('Control+z');
  expect(await sizes(editor)).toEqual([1, 1]);
  await page.mouse.down();
  await page.mouse.up();
  await expect(bar(editor)).toContainText('Pick one of the marked edges');
});

test('a double click on the second edge joins, and opens no motif', async ({ editor, page }) => {
  await editor.openText(APART);
  const [square, decagon] = [await editor.tile(0), await editor.tile(1)];
  await page.mouse.click(at(square.edges, 1).x, at(square.edges, 1).y);
  await page.mouse.dblclick(at(decagon.edges, 5).x, at(decagon.edges, 5).y);
  expect(await sizes(editor)).toEqual([2]);
  await page.waitForTimeout(300);
  await expect(page.getByRole('region', { name: /^(Square|Decagon)$/ })).toBeHidden();
  // Only what comes later breaks it.
  await expect.poll(() => isRed(editor)).toBe(true);
  expect(await sizes(editor)).toEqual([2]);
});

test('an edge that is let go somewhere else has only moved its group', async ({ editor, page }) => {
  await editor.openText(APART);
  const square = await editor.tileWith(4);
  const decagon = await editor.tileWith(10);
  const target = at(decagon.edges, 5);
  const beside = beyond(decagon, target, 30);
  const strong = async () =>
    (await marks(editor)).filter(({ color }) => color === ACCENT).flatMap(({ edges }) => edges);
  await editor.drag(at(square.edges, 1), beside, {
    meanwhile: async () => {
      // Only the edge that is held.
      const [held, ...others] = await strong();
      expect(held && far(held, beside)).toBeLessThan(1);
      expect(others).toEqual([]);
    },
  });
  await page.mouse.move(beside.x - 200, beside.y - 200);
  expect(await strong()).toEqual([]);
  expect(await sizes(editor)).toEqual([1, 1]);
  expect(far(at((await editor.tileWith(4)).edges, 1), beside)).toBeLessThan(1);

  // Escape puts it back, also when it is near.
  const before = await editor.tileWith(4);
  await editor.drag(at(before.edges, 1), target, { meanwhile: () => page.keyboard.press('Escape') });
  expect(await sizes(editor)).toEqual([1, 1]);
  expect(await editor.tileWith(4)).toEqual(before);
});

test('dragging by the inside of a tile marks no edge, also near one that would fit', async ({ editor }) => {
  await editor.openText(APART);
  const [square, decagon] = [await editor.tile(0), await editor.tile(1)];
  const edge = at(square.edges, 1);
  const target = at(decagon.edges, 5);
  const to = {
    x: square.middle.x + target.x - edge.x,
    y: square.middle.y + target.y - edge.y,
  };
  await editor.drag(square.middle, to, {
    meanwhile: async () => expect(await marks(editor)).toEqual([]),
  });
  expect(await sizes(editor)).toEqual([1, 1]);
});

test('while an edge waits, only the edges that it can be joined to are marked', async ({ editor, page }) => {
  await editor.openText(
    designText(
      [SQUARE, RECTANGLE, TRIANGLE],
      place(SQUARE, 0, 0),
      place(RECTANGLE, 150, 0, 30),
      place(TRIANGLE, 300, 0),
    ),
  );
  const [square, rectangle, triangle] = [await editor.tile(0), await editor.tile(1), await editor.tile(2)];
  await page.mouse.click(at(square.edges, 0).x, at(square.edges, 0).y);
  const { x, y } = await editor.canvasBox();
  await page.mouse.move(x + 20, y + 20);
  const all = await marks(editor);
  expect(all.filter(({ color }) => color === ACCENT).flatMap(({ edges }) => edges)).toHaveLength(1);
  const paler = all.filter(({ color }) => color !== ACCENT);
  // Strong enough to be told from white and from the gray of the others.
  for (const { color } of paler) expect(color).toMatch(/ \/ 0\.75\)$/);
  const fitting = paler.flatMap(({ edges }) => edges);
  // Not its own ones, and not the two long ones.
  const expected = [at(rectangle.edges, 1), at(rectangle.edges, 3), ...triangle.edges];
  expect(fitting).toHaveLength(expected.length);
  for (const edge of expected) expect(Math.min(...fitting.map((mark) => far(mark, edge)))).toBeLessThan(0.01);
});

test('Escape, a click beside the tiles or another click on the edge end its wait', async ({
  editor,
  page,
}) => {
  await editor.openText(APART);
  const edge = at((await editor.tile(0)).edges, 1);
  const { x, y } = await editor.canvasBox();
  const ways: readonly (() => Promise<void>)[] = [
    () => page.keyboard.press('Escape'),
    () => page.mouse.click(x + 20, y + 20),
    () => page.mouse.click(edge.x, edge.y),
    () => bar(editor).getByRole('button').click(),
  ];
  for (const end of ways) {
    await page.mouse.click(edge.x, edge.y);
    await expect(bar(editor)).toContainText('Pick one');
    await end();
    await expect(bar(editor)).toBeEmpty();
  }
  await expect(editor.button('Undo')).toBeDisabled();
});

test('a refused join says why, and the edge goes on waiting', async ({ editor, page }) => {
  await editor.openText(
    designText([SQUARE, RECTANGLE], place(SQUARE, 0, 0), place(RECTANGLE, 150, 0, 30), place(SQUARE, 0, 150)),
  );
  // Where they were at first, because what is clicked comes to the front.
  const tiles = (await editor.groups()).flat();
  const click = async (group: number, edge: number) => {
    const place = at(at(tiles, group).edges, edge);
    await page.mouse.click(place.x, place.y);
  };
  await click(0, 1);
  await click(1, 0);
  await expect(editor.notice).toContainText('different lengths');
  await click(0, 2);
  await expect(editor.notice).toContainText('already in the same group');
  expect(await sizes(editor)).toEqual([1, 1, 1]);
  await click(1, 3);
  expect(await sizes(editor)).toEqual([1, 2]);
});

/** Two joined squares, and a third one apart from them that is cropped to a triangle. */
const ONE_CROPPED = designText(
  [SQUARE],
  place(SQUARE, 0, 0),
  {
    kind: 'joinEdges',
    fixed: { tile: tileId('made0'), edge: edgeIndex(0, 4) },
    moving: { def: SQUARE.id, edge: edgeIndex(2, 4) },
  },
  place(SQUARE, 200, 0),
  {
    kind: 'setCrop',
    group: groupId('made5'),
    crop: {
      corners: [
        { x: -60, y: -60 },
        { x: -60, y: 60 },
        { x: 60, y: 0 },
      ],
      isOn: true,
    },
  },
);

/** Two joined squares that are cropped to a triangle at their left, and a third one apart from them. */
const PAIR_CROPPED = designText(
  [SQUARE],
  place(SQUARE, 0, 0),
  {
    kind: 'joinEdges',
    fixed: { tile: tileId('made0'), edge: edgeIndex(0, 4) },
    moving: { def: SQUARE.id, edge: edgeIndex(2, 4) },
  },
  place(SQUARE, 200, 0),
  {
    kind: 'setCrop',
    group: groupId('made1'),
    crop: {
      corners: [
        { x: 110, y: -60 },
        { x: 110, y: 60 },
        { x: 30, y: 0 },
      ],
      isOn: true,
    },
  },
);

/** A cropped square, and two that are linked to each other. */
const CROPPED_AND_LINKED = designText(
  [SQUARE],
  place(SQUARE, 0, 0),
  {
    kind: 'setCrop',
    group: groupId('made1'),
    crop: {
      corners: [
        { x: -60, y: -60 },
        { x: -60, y: 60 },
        { x: 60, y: 0 },
      ],
      isOn: true,
    },
  },
  place(SQUARE, 200, 0),
  place(SQUARE, 400, 0),
  linkOf('made2', 'made4'),
);

test('joining a cropped group to a larger one says that its crop is gone', async ({ editor, page }) => {
  await editor.openText(ONE_CROPPED);
  const [pair = [], single = []] = await editor.groups();
  // The free edges that face each other.
  const right = pair.flatMap(({ edges }) => edges).sort((a, b) => b.x - a.x);
  const left = at(single, 0).edges.toSorted((a, b) => a.x - b.x);
  for (const { x, y } of [at(right, 0), at(left, 0)]) await page.mouse.click(x, y);
  await expect(editor.notice).toContainText('The crop on the smaller group was lost due to the join.');
  expect(await sizes(editor)).toEqual([3]);
  await editor.button('Undo').click();
  expect(await sizes(editor)).toEqual([2, 1]);
});

test('joining tiles to a cropped group turns its crop off, and says so', async ({ editor, page }) => {
  await editor.openText(PAIR_CROPPED);
  const [pair = [], single = []] = await editor.groups();
  const right = pair.flatMap(({ edges }) => edges).sort((a, b) => b.x - a.x);
  const left = at(single, 0).edges.toSorted((a, b) => a.x - b.x);
  for (const { x, y } of [at(right, 0), at(left, 0)]) await page.mouse.click(x, y);
  await expect(editor.notice).toContainText('The crop was turned off because the tiles changed.');
  await expect(page.getByRole('checkbox', { name: 'Crop' })).not.toBeChecked();
});

test('a tile that is detached and put back is cropped again with one click', async ({ editor, page }) => {
  await editor.open('festival_colored');
  const tiles = at(await editor.groups(), 0);
  const before = tiles.length;
  const edges = tiles.flatMap((tile) => tile.edges);
  // The joined edge that is the farthest to the right, and the tile beyond it.
  const [joined] = edges
    .filter((edge) => edges.filter((other) => far(edge, other) < 0.5).length === 2)
    .sort((a, b) => b.x - a.x);
  if (!joined) throw new Error('Nothing is joined');
  const [outer] = tiles
    .filter((tile) => tile.edges.some((edge) => far(edge, joined) < 0.5))
    .sort((a, b) => b.middle.x - a.middle.x);
  await detach(editor, at(outer ? [outer] : [], 0));
  expect((await sizes(editor)).toSorted((a, b) => a - b)).toEqual([1, before - 1]);
  // Further away, so that the two edges can be told from each other.
  const tile = at((await editor.groups()).find((group) => group.length === 1) ?? [], 0);
  const by = { x: 80, y: 0 };
  await editor.drag(tile.middle, shifted(tile.middle, by));
  const parts = (await editor.groups()).toSorted((a, b) => a.length - b.length);
  for (const [group, place] of [
    [parts[0], shifted(joined, by)],
    [parts[1], joined],
  ] as const) {
    const [edge] = (group ?? [])
      .flatMap(({ edges: own }) => own)
      .sort((a, b) => far(a, place) - far(b, place));
    await page.mouse.click(edge?.x ?? 0, edge?.y ?? 0);
  }
  expect(await sizes(editor)).toEqual([before]);
  expect(await dashedLine(editor)).toEqual([]);
  await page.getByRole('checkbox', { name: 'Crop' }).click();
  expect(await dashedLine(editor)).toHaveLength(4);
});

test('an edge is told when nothing fits it', async ({ editor, page }) => {
  await editor.openText(designText([RECTANGLE, SQUARE], place(RECTANGLE, 0, 0), place(SQUARE, 150, 0)));
  const edge = at((await editor.tile(0)).edges, 0);
  await page.mouse.click(edge.x, edge.y);
  await expect(bar(editor)).toContainText('No compatible edge on the canvas found');
});

test('a click on an edge that alone holds two tiles together breaks it, and a double click no more than one', async ({
  editor,
  page,
}) => {
  await editor.openText(squares(4, 1));
  const joined = at((await editor.tile(0, 1)).edges, 3);
  await page.mouse.move(joined.x, joined.y);
  expect((await marks(editor)).map(({ color }) => color)).toEqual([RED]);
  await page.mouse.dblclick(joined.x, joined.y);
  expect(await sizes(editor)).toEqual([2, 2]);
  await editor.button('Undo').click();
  expect(await sizes(editor)).toEqual([4]);
});

test('a click right after undoing a break counts again', async ({ editor, page }) => {
  await editor.openText(squares(4, 1));
  const joined = at((await editor.tile(0, 1)).edges, 3);
  // All within the time of a double click.
  await page.mouse.click(joined.x, joined.y);
  await page.keyboard.press('Control+z');
  await page.mouse.click(joined.x, joined.y);
  expect(await sizes(editor)).toHaveLength(2);
});

test('while an edge waits, a click on a joined one breaks nothing', async ({ editor, page }) => {
  await editor.open('girih_ii');
  await editor.palette.getByRole('button', { name: /^Decagon/ }).press('Enter');
  const added = at((await editor.tile(1)).edges, 0);
  await page.mouse.click(added.x, added.y);
  const edges = at(await editor.groups(), 0).flatMap((tile) => tile.edges);
  const { middle } = await editor.bounds();
  const joined = edges
    .filter((edge) => edges.filter((other) => far(edge, other) < 0.5).length === 2)
    .sort((p, q) => far(p, middle) - far(q, middle))[0];
  if (!joined) throw new Error('Nothing is joined');
  await page.mouse.move(joined.x, joined.y);
  expect((await marks(editor)).some(({ color }) => color === RED)).toBe(false);
  await page.mouse.click(joined.x, joined.y);
  await expect(editor.notice).toContainText('already joined');
  await expect(bar(editor)).toContainText('Pick one of the marked edges');
  expect(await sizes(editor)).toEqual([1, 101]);
});

test.describe('joining edges without moving tiles', () => {
  const switchOf = (editor: EditorPage) =>
    editor.page.getByRole('menuitemcheckbox', { name: 'Join edges without moving tiles' });
  const flip = async (editor: EditorPage) => {
    await editor.button('More options').click();
    await switchOf(editor).click();
  };

  test('links two edges where they are, which shows when the mouse is on one', async ({ editor, page }) => {
    await editor.openText(APART);
    await flip(editor);
    await expect(switchOf(editor)).toHaveAttribute('aria-checked', 'true');
    await expect(switchOf(editor)).toHaveAccessibleDescription(/don’t lie flat/);
    await page.keyboard.press('Escape');
    const before = (await editor.groups()).flat();
    const [one, other] = [at(at(before, 0).edges, 1), at(at(before, 1).edges, 5)];
    await page.mouse.click(one.x, one.y);
    await page.mouse.click(other.x, other.y);
    // They stay two groups, and both have the edge dashed.
    expect(await sizes(editor)).toEqual([1, 1]);
    // Whatever is pressed comes to the front, so the order changes.
    const middles = async () =>
      (await editor.groups())
        .flat()
        .map(({ middle }) => middle)
        .sort((p, q) => p.x - q.x);
    const after = await middles();
    for (const { middle } of before) expect(Math.min(...after.map((to) => far(to, middle)))).toBe(0);
    const dashed = editor.canvas.locator('.stroke-edge-joined path:last-child');
    expect(await dashed.evaluateAll((paths) => paths.map((path) => path.getAttribute('d') !== ''))).toEqual([
      true,
      true,
    ]);

    for (const under of [one, other]) {
      await page.mouse.move(under.x, under.y);
      const marked = await marks(editor);
      expect(marked.map(({ color }) => color)).toEqual([RED, RED, RED]);
      const drawn = marked.flatMap(({ edges }) => edges);
      const middle = { x: (one.x + other.x) / 2, y: (one.y + other.y) / 2 };
      // A line leads from one to the other.
      for (const wanted of [one, other, middle])
        expect(Math.min(...drawn.map((mark) => far(mark, wanted)))).toBeLessThan(0.01);
    }
    // A click takes the link away, and nothing moves.
    await page.mouse.click(one.x, one.y);
    expect(await dashed.evaluateAll((paths) => paths.map((path) => path.getAttribute('d')))).toEqual([
      '',
      '',
    ]);
    expect(await middles()).toEqual(after);
  });

  test('leaves the outline to the one group that a drag would move', async ({ editor, page }) => {
    await editor.openText(LINKED);
    const outlined = () =>
      editor.canvas
        .locator('[data-group]')
        .evaluateAll((groups) => groups.map((group) => group.querySelector(':scope > use') !== null));
    const { middle, vertices, edges } = await editor.tileWith(4);
    const [free, linked] = [at(edges, 0), at(edges, 1)];
    for (const { x, y } of [middle, at(vertices, 0), free, linked]) {
      await page.mouse.move(x, y);
      await expect.poll(outlined).toEqual([true, false]);
    }
    // The other end of the link is still marked.
    expect((await marks(editor)).map(({ color }) => color)).toEqual([RED, RED, RED]);
  });

  test('isn’t possible for a cropped group, and that is said', async ({ editor, page }) => {
    await editor.openText(ONE_CROPPED);
    await flip(editor);
    await page.keyboard.press('Escape');
    const [pair = [], single = []] = await editor.groups();
    const cropped = at(at(single, 0).edges, 0);
    await page.mouse.click(cropped.x, cropped.y);
    await expect(bar(editor)).toContainText('This group is cropped, so its edges can’t be joined without');
    const [other] = pair.flatMap(({ edges }) => edges).sort((a, b) => a.x - b.x);
    if (!other) throw new Error('No edge');
    await page.mouse.click(other.x, other.y);
    await expect(editor.notice).toContainText('A group can’t be cropped and also have edges that are joined');
    await expect(editor.button('Undo')).toBeDisabled();
  });

  test('doesn’t keep a group from being joined to a cropped one, but the crop stays off then', async ({
    editor,
    page,
  }) => {
    await editor.openText(CROPPED_AND_LINKED);
    const [cropped = [], linked = []] = await editor.groups();
    // Those at the sides are linked.
    const lower = at(cropped, 0).edges.toSorted((a, b) => b.y - a.y);
    const upper = at(linked, 0).edges.toSorted((a, b) => a.y - b.y);
    // The cropped one stays.
    for (const { x, y } of [at(upper, 0), at(lower, 0)]) await page.mouse.click(x, y);
    expect((await sizes(editor)).toSorted()).toEqual([1, 2]);
    await expect(editor.notice).toContainText('The crop was turned off');
    await page.getByRole('checkbox', { name: 'Crop' }).click();
    await expect(editor.notice).toContainText('A group can’t be cropped and also have edges that are joined');
  });

  test('a double click takes a link away and picks nothing', async ({ editor, page }) => {
    await editor.openText(LINKED);
    const { edges } = await editor.tileWith(4);
    const linked = at(edges, 1);
    await page.mouse.dblclick(linked.x, linked.y);
    await expect(editor.canvas.locator('.stroke-edge-joined path:last-child[d]:not([d=""])')).toHaveCount(0);
    await expect(bar(editor)).toBeEmpty();
    // A single click still picks it, and another one lets go of it.
    await page.mouse.move(linked.x + 60, linked.y + 60);
    await page.waitForTimeout(600);
    await page.mouse.click(linked.x, linked.y);
    await expect(bar(editor)).toContainText('Pick one of the marked edges');
  });

  test('a link made by dragging turns red under a mouse that nobody moves, and a click takes it away', async ({
    editor,
    page,
  }) => {
    await editor.openText(APART);
    await flip(editor);
    await page.keyboard.press('Escape');
    const [square, decagon] = [await editor.tileWith(4), await editor.tileWith(10)];
    const end = shifted(at(decagon.edges, 5), { x: -8, y: 4 });
    const redAfter = await watchRed(editor);
    await editor.drag(at(square.edges, 1), end);
    await expect(editor.button('Undo')).toBeEnabled();
    await expect.poll(() => isRed(editor)).toBe(true);
    expect(await redAfter()).toBeGreaterThan(QUIET);
    await page.mouse.down();
    await page.mouse.up();
    await expect(editor.canvas.locator('.stroke-edge-joined path:last-child[d]:not([d=""])')).toHaveCount(0);
  });

  test('a linked group moves alone, and its copy takes the other along', async ({ editor, page }) => {
    await editor.openText(APART);
    await flip(editor);
    await page.keyboard.press('Escape');
    const [square, decagon] = [await editor.tileWith(4), await editor.tileWith(10)];
    await page.mouse.click(at(square.edges, 1).x, at(square.edges, 1).y);
    await page.mouse.click(at(decagon.edges, 5).x, at(decagon.edges, 5).y);
    await editor.drag(square.middle, shifted(square.middle, { x: -40, y: 30 }));
    expect(await editor.tileWith(10)).toEqual(decagon);
    expect(far((await editor.tileWith(4)).middle, shifted(square.middle, { x: -40, y: 30 }))).toBeLessThan(1);
    await page.keyboard.press('d');
    expect(await sizes(editor)).toEqual([1, 1, 1, 1]);
    await expect(bar(editor)).toContainText('Square, joined to another group');
    await expect(editor.notice).toContainText('Copied with the group that is joined to it.');
    await editor.button('Undo').click();
    expect(await sizes(editor)).toEqual([1, 1]);
  });

  test('works within a group, and can be turned off whatever is joined like that', async ({
    editor,
    page,
  }) => {
    await editor.openText(designText([SQUARE], place(SQUARE, 0, 0)));
    const before = await editor.tile(0);
    const [left, right] = [at(before.edges, 1), at(before.edges, 3)];
    const join = async () => {
      await page.mouse.click(left.x, left.y);
      await page.mouse.click(right.x, right.y);
    };
    await join();
    await expect(editor.notice).toContainText('already in the same group');
    await page.keyboard.press('Escape');
    await flip(editor);
    await page.keyboard.press('Escape');
    await join();
    await expect(editor.button('Undo')).toBeEnabled();
    expect(await editor.tile(0)).toEqual(before);
    await page.mouse.move(left.x, left.y);
    expect((await marks(editor)).map(({ color }) => color)).toEqual([RED, RED]);

    await flip(editor);
    await expect(switchOf(editor)).toHaveAttribute('aria-checked', 'false');
  });

  test('is said at the canvas for as long as it is on', async ({ editor, page }) => {
    await editor.openText(APART);
    const line = page.getByText('Joining edges without moving tiles');
    await expect(line).toBeHidden();
    await flip(editor);
    await page.keyboard.press('Escape');
    await expect(line).toBeVisible();
    await page.getByRole('button', { name: /^Turn off/ }).click();
    await expect(line).toBeHidden();
    // Tiles snap again.
    const [square, decagon] = [await editor.tile(0), await editor.tile(1)];
    await editor.drag(at(square.edges, 1), shifted(at(decagon.edges, 5), { x: -6 }));
    expect(await gap(editor)).toBeLessThan(0.01);
  });

  test('an edge that is dragged to another one is linked where it is let go, in one step', async ({
    editor,
    page,
  }) => {
    await editor.openText(APART);
    await flip(editor);
    await page.keyboard.press('Escape');
    const square = await editor.tile(0);
    const target = at((await editor.tile(1)).edges, 5);
    const to = shifted(target, { x: -8 });
    await editor.drag(at(square.edges, 1), to);
    expect(await sizes(editor)).toEqual([1, 1]);
    expect(far(at((await editor.tileWith(4)).edges, 1), to)).toBeLessThan(0.5);
    await editor.button('Undo').click();
    expect(await editor.tileWith(4)).toEqual(square);
    await expect(editor.button('Undo')).toBeDisabled();
  });
});

test('tiles snap to a design that has edges linked where they are', async ({ editor, page }) => {
  await editor.open('rampart');
  const dashes = editor.canvas.locator('.stroke-edge-joined path:last-child');
  const links = async () => (await dashes.first().getAttribute('d'))?.split('M').length;
  const before = await links();
  expect(before).toBeGreaterThan(8);
  const tiles = at(await editor.groups(), 0);
  const edges = tiles.flatMap((tile) => tile.edges);
  const outermost = at(
    edges.toSorted((a, b) => b.x - a.x),
    0,
  );
  await card(editor, 'Dodecagon').first().press('Enter');
  const added = await editor.tile(1);
  await page.keyboard.press('Escape');
  await editor.drag(at(added.edges, 0), shifted(outermost, { x: 5 }));
  expect(await sizes(editor)).toEqual([tiles.length + 1]);
  const joined = await editor.tile(0, tiles.length);
  expect(Math.min(...joined.edges.flatMap((a) => edges.map((b) => far(a, b))))).toBeLessThan(0.01);
  expect(await links()).toBe(before);
});

test('two tiles can be joined with the keyboard alone', async ({ editor, page }) => {
  await editor.openText(APART);
  const decagon = await editor.tile(1);
  await editor.canvas.focus();
  await page.keyboard.press('g');
  await expect(bar(editor)).toContainText('Square');
  await page.keyboard.press('e');
  await expect(bar(editor)).toContainText('Pick one of the marked edges');
  await page.keyboard.press('e');
  await page.keyboard.press('Shift+E');
  const first = at((await editor.tileWith(4)).edges, 0);
  await page.keyboard.press('ArrowRight');
  await expect(bar(editor)).toContainText('Press Enter');
  const picked = (await marks(editor)).filter(({ color }) => color === ACCENT).flatMap(({ edges }) => edges);
  // The nearest one comes first.
  const nearest = Math.min(...decagon.edges.map((edge) => far(edge, first)));
  const goal = picked.find((edge) => far(edge, first) > 1);
  expect(goal && far(goal, first)).toBeCloseTo(nearest, 3);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Enter');
  expect(await sizes(editor)).toEqual([2]);
  expect(await gap(editor)).toBeLessThan(0.01);
  await expect(bar(editor)).toContainText('Group of 2 tiles');
});
