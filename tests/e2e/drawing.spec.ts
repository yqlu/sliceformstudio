import type { Locator } from '@playwright/test';
import { degrees, edgeIndex, radians, tileDefId, tileId } from '../../src/core/brand.ts';
import type { Command } from '../../src/core/commands/command.ts';
import { EMPTY_DESIGN } from '../../src/core/model/design.ts';
import type { TileDef } from '../../src/core/model/tile.ts';
import { corpusText } from '../support/recordings.ts';
import { savedText } from '../support/savedFile.ts';
import { DECAGON, designText, place, RECTANGLE, SQUARE, TRIANGLE } from './support/designs.ts';
import type { EditorPage, Place, TileOnScreen } from './support/editorPage.ts';
import { MotifPanel } from './support/motifPanel.ts';
import { expect, test } from './support/test.ts';
import { at, beyond, card, colorAt, drawnOn, far, GRAY, middlesOf } from './support/tileParts.ts';

/** How far a place is from the nearest side of a tile. */
const toBorder = ({ vertices }: TileOnScreen, { x, y }: Place): number =>
  Math.min(
    ...vertices.map((a, i) => {
      const b = at(vertices, (i + 1) % vertices.length);
      const length = far(a, b);
      const along = ((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / length;
      const nearest = Math.min(1, Math.max(0, along / length));
      return far({ x, y }, { x: a.x + (b.x - a.x) * nearest, y: a.y + (b.y - a.y) * nearest });
    }),
  );

/** All strands go from side to side of their own tile, and end where a strand of the next tile does. */
async function expectStrandsInPlace(editor: EditorPage): Promise<void> {
  const tiles = (await editor.groups()).flat();
  const strands = await editor.strands();
  expect(strands).toHaveLength(tiles.length);
  expect(Math.min(...strands.map(({ length }) => length))).toBeGreaterThan(0);
  const ends = strands.map((ofTile) => ofTile.flatMap((strand) => [at(strand, 0), at(strand, -1)]));
  for (const [i, tile] of tiles.entries()) {
    for (const end of at(ends, i)) {
      expect(toBorder(tile, end), `strand of tile ${i}`).toBeLessThan(0.5);
      for (const [j, other] of tiles.entries()) {
        const isShared = i !== j && other.edges.some((a) => tile.edges.some((b) => far(a, b) < 0.5));
        if (!isShared || toBorder(other, end) > 0.1) continue;
        const nearest = Math.min(...at(ends, j).map((others) => far(others, end)));
        expect(nearest, `between tiles ${i} and ${j}`).toBeLessThan(0.5);
      }
    }
  }
}

test('strands are on their tiles, which are turned in many ways', async ({ editor }) => {
  await editor.open('girih_ii');
  await expectStrandsInPlace(editor);
});

test('strands of inferred tiles are there too', async ({ editor }) => {
  await editor.openText(corpusText('old/5star_infer_v02'));
  await expectStrandsInPlace(editor);
});

/** Where a tile is free of strands: near a corner. */
const nearCorner = ({ middle, vertices }: TileOnScreen): Place => {
  const corner = at(vertices, 0);
  return { x: corner.x + (middle.x - corner.x) * 0.3, y: corner.y + (middle.y - corner.y) * 0.3 };
};
/** The parts of a color. Browsers round a little differently when one lies over another. */
const partsOf = (color: string): readonly number[] => (color.match(/\d+/g) ?? []).map(Number);

for (const [mode, { tile, inferred, selected, inferredSelected }] of [
  [
    'light',
    {
      tile: 'rgb(248, 250, 252)',
      inferred: 'rgb(255, 251, 212)',
      selected: 'rgb(213, 225, 245)',
      inferredSelected: 'rgb(255, 242, 139)',
    },
  ],
  [
    'dark',
    {
      tile: 'rgb(27, 33, 42)',
      inferred: 'rgb(49, 46, 19)',
      selected: 'rgb(40, 54, 76)',
      inferredSelected: 'rgb(82, 76, 25)',
    },
  ],
] as const) {
  test(`inferred tiles are yellow, also if they are selected, in ${mode} mode`, async ({ editor, page }) => {
    const square: TileDef = { ...SQUARE, motif: { kind: 'infer' } };
    const joined = (def: TileDef, edge: number): Command => ({
      kind: 'joinEdges',
      fixed: { tile: tileId('made0'), edge: edgeIndex(edge, 10) },
      moving: { def: def.id, edge: edgeIndex(0, 3) },
    });
    await page.emulateMedia({ colorScheme: mode });
    await editor.openText(
      designText([DECAGON, square, TRIANGLE], place(DECAGON, 0, 0), joined(square, 0), joined(TRIANGLE, 5)),
    );
    const [ofDecagon, ofSquare] = [await editor.tileWith(10), await editor.tileWith(4)].map(nearCorner);
    const isDrawn = async (place: Place | undefined, color: string) => {
      const drawn = partsOf(await colorAt(editor, place ?? { x: 0, y: 0 }));
      return partsOf(color).every((part, i) => Math.abs(part - (drawn[i] ?? Number.NaN)) <= 1);
    };
    await expect.poll(() => isDrawn(ofDecagon, tile)).toBe(true);
    await expect.poll(() => isDrawn(ofSquare, inferred)).toBe(true);
    for (const [name, color] of [
      ['Decagon', tile],
      ['Square', inferred],
    ] as const)
      await expect(card(editor, name).locator('svg > path').first()).toHaveCSS('fill', color);

    // What is clicked is marked a second time.
    const { middle } = await editor.tileWith(3);
    await page.mouse.click(middle.x, middle.y);
    await expect.poll(() => isDrawn(ofDecagon, selected)).toBe(true);
    await expect.poll(() => isDrawn(ofSquare, inferredSelected)).toBe(true);
  });
}

test('edges are green where tiles are joined, and gray everywhere else', async ({ editor }) => {
  await editor.open('girih_ii');
  const edges = (await editor.groups()).flat().flatMap((tile) => tile.edges);
  const isJoined = (edge: Place) => edges.filter((other) => far(edge, other) < 0.5).length === 2;
  const [joined, free] = [edges.filter(isJoined), edges.filter((edge) => !isJoined(edge))];
  const drawn = {
    joined: await middlesOf(editor.canvas.locator('.stroke-edge-joined path:first-child')),
    free: await middlesOf(editor.canvas.locator('path[id^="free-edges"]')),
  };
  // One line for both edges of a join.
  expect(drawn.joined).toHaveLength(joined.length / 2);
  expect(drawn.free).toHaveLength(free.length);
  const toNearest = (places: readonly Place[], one: Place) =>
    Math.min(...places.map((other) => far(other, one)));
  for (const edge of joined) expect(toNearest(drawn.joined, edge)).toBeLessThan(0.5);
  for (const edge of free) expect(toNearest(drawn.free, edge)).toBeLessThan(0.5);
});

test('edges that are linked where they are have dashes', async ({ editor }) => {
  await editor.open('rampart');
  const edges = (await editor.groups()).flat().flatMap((tile) => tile.edges);
  const linked = editor.canvas.locator('.stroke-edge-joined path:last-child');
  await expect(linked).toHaveCSS('stroke-dasharray', /\d/);
  const drawn = await middlesOf(linked);
  // Two for each of its 8 links.
  expect(drawn).toHaveLength(16);
  for (const middle of drawn) {
    expect(Math.min(...edges.map((edge) => far(edge, middle)))).toBeLessThan(0.5);
  }
});

test('edges lie in front of the strands', async ({ editor, page }) => {
  await editor.openText(designText([SQUARE], place(SQUARE, 0, 0)));
  const { x, y, middle } = await editor.canvasBox();
  await page.mouse.move(middle.x, middle.y);
  await page.mouse.wheel(0, -900);
  await expect.poll(() => editor.zoom()).toBeGreaterThan(300);
  await page.mouse.move(x + 20, y + 20);
  const square = await editor.tile(0);
  // Two strands meet in the middle of each edge. A little further in, both would cover it.
  for (const edge of square.edges) {
    await expect.poll(() => colorAt(editor, beyond(square, edge, -1))).toBe(GRAY);
  }
});

test('a motif looks the same on the canvas, in the palette and in its panel', async ({ editor, page }) => {
  await editor.open('festival');
  /** The colors of all lines of a kind, wherever they are on the page. */
  const colors = (line: string) =>
    page.evaluate((selector) => {
      const lines = [...document.querySelectorAll(selector)];
      return {
        count: lines.length,
        colors: [...new Set(lines.map((each) => getComputedStyle(each).stroke))],
      };
    }, line);
  const [strands, edges] = [await colors('.stroke-strand'), await colors('.stroke-edge-free')];
  expect([strands.colors.length, edges.colors.length]).toEqual([1, 1]);
  const panel = new MotifPanel(editor);
  await panel.open(0);
  // The panel has the drawing and all motifs to choose from.
  await expect.poll(async () => (await colors('.stroke-strand')).count).toBeGreaterThan(strands.count + 4);
  expect((await colors('.stroke-strand')).colors).toEqual(strands.colors);
  expect((await colors('.stroke-edge-free')).colors).toEqual(edges.colors);
});

test('a selected group is filled with blue', async ({ editor, page }) => {
  // Without strands, so that there is nothing else in the middle.
  await editor.openText(designText([RECTANGLE], place(RECTANGLE, 0, 0), place(RECTANGLE, 200, 0)));
  const [{ middle }, other] = [await editor.tile(0), await editor.tile(1)];
  const { x, y } = await editor.canvasBox();
  const blueAt = async (spot: Place) => {
    const [r = 0, , b = 0] = [...(await colorAt(editor, spot)).matchAll(/\d+/g)].map(Number);
    return b - r;
  };
  expect(await blueAt(middle)).toBeLessThan(10);
  await page.mouse.click(middle.x, middle.y);
  await page.mouse.move(x + 20, y + 20);
  await expect.poll(() => blueAt(middle)).toBeGreaterThan(25);
  expect(await blueAt(other.middle)).toBeLessThan(10);
});

test.describe('a tile in the palette that is turned', () => {
  /** A parallelogram, 60 px wide and 24 px high. It has no mirror axis, so it lies as it was made. */
  const slanted = (id: string, turn: number): TileDef => ({
    id: tileDefId(id),
    shape: {
      kind: 'measured',
      vertices: [
        { x: -30, y: -12 },
        { x: 18, y: -12 },
        { x: 30, y: 12 },
        { x: -18, y: 12 },
      ],
    },
    motif: { kind: 'hankin', angle: degrees(60), offset: 0 },
    turn: radians(turn),
  });
  const TURNED = savedText({
    ...EMPTY_DESIGN,
    palette: [slanted('straight', 0), slanted('turned', Math.PI / 2)],
  });
  /** From the corners of each path, because the browser puts a turned box around what is turned. */
  const widthsOf = (paths: Locator) =>
    paths.evaluateAll((all) =>
      all.map((path) => {
        const toWindow = (path instanceof SVGPathElement && path.getScreenCTM()) || new DOMMatrix();
        const corners = (path.getAttribute('d') ?? '').matchAll(/[ML](\S+?) ([^MLZ]+)/g);
        const xs = [...corners].map(
          ([, x, y]) => new DOMPoint(Number(x), Number(y)).matrixTransform(toWindow).x,
        );
        return Math.max(...xs) - Math.min(...xs);
      }),
    );
  const drawings = (editor: EditorPage) => card(editor, '4-sided tile').locator('svg');
  /** Between the middles of two sides. Strands reach from side to side. */
  const [WIDE, HIGH] = [48, 24];

  test('is drawn like that, with its strands', async ({ editor }) => {
    await editor.openText(TURNED);
    const outlines = await widthsOf(drawings(editor).locator('> path:first-child'));
    expect(outlines[0]).toBeCloseTo(60, 0);
    expect(outlines[1]).toBeCloseTo(24, 0);
    const strands = await widthsOf(drawings(editor).locator('> path:nth-child(2)'));
    expect(strands[0]).toBeCloseTo(WIDE, 0);
    expect(strands[1]).toBeCloseTo(HIGH, 0);
  });

  test('is still so on its way to the canvas', async ({ editor, page }) => {
    await editor.openText(TURNED);
    const { middle } = await editor.canvasBox();
    await editor.drag((await drawnOn(card(editor, '4-sided tile').last())).middle, middle, {
      meanwhile: async () => {
        const [outline, strands] = await widthsOf(page.locator('.fixed svg path'));
        expect(outline).toBeCloseTo(24, 0);
        expect(strands).toBeCloseTo(HIGH, 0);
      },
    });
    const { vertices } = await editor.tile(0);
    const xs = vertices.map(({ x }) => x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(24, 0);
  });
});

test('tiles share the paths of their strands: of a definition, or of the surroundings of an inferred tile', async ({
  editor,
}) => {
  await editor.openText(corpusText('old/5star_infer_v02'));
  const strands = editor.canvas.locator('[data-group] > .stroke-strand');
  await expect(strands.locator('use')).toHaveCount(16);
  await expect(strands.locator('path')).toHaveCount(0);
  const [paths, used] = await Promise.all([
    editor.canvas
      .locator('defs path')
      .evaluateAll((all) => all.map((path) => [`#${path.id}`, path.getAttribute('d')?.length ?? 0] as const)),
    strands.locator('use').evaluateAll((all) => all.map((use) => use.getAttribute('href') ?? '')),
  ]);
  expect(new Set(used)).toEqual(new Set(paths.map(([id]) => id)));
  // Each of the five inferred tiles has other neighbors.
  expect(paths).toHaveLength(6);
  expect(Math.min(...paths.map(([, length]) => length))).toBeGreaterThan(20);
});

test('moving a group doesn’t draw it again', async ({ editor }) => {
  await editor.open('girih_ii');
  const strands = await editor.canvas.locator('[data-group] > .stroke-strand').elementHandle();
  const changes = await strands?.evaluateHandle((element) => {
    const records: MutationRecord[] = [];
    const observer = new MutationObserver((more) => records.push(...more));
    observer.observe(element, { attributes: true, childList: true, subtree: true });
    return records;
  });
  const { middle } = await editor.tile(0);
  await editor.drag(middle, { x: middle.x + 50, y: middle.y });
  await expect(editor.button('Undo')).toBeEnabled();
  expect(await changes?.evaluate((records) => records.length)).toBe(0);
});
