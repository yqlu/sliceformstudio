import type { Locator } from '@playwright/test';
import { type EditorPage, type Place, type TileOnScreen, tileFrom } from './editorPage.ts';

export const far = (a: Place, b: Place): number => Math.hypot(a.x - b.x, a.y - b.y);
export const shifted = ({ x, y }: Place, by: Partial<Place>): Place => ({
  x: x + (by.x ?? 0),
  y: y + (by.y ?? 0),
});

/** From the middle of a tile, further out than one of its edges. */
export const beyond = ({ middle }: TileOnScreen, edge: Place, px: number): Place => {
  const part = 1 + px / far(middle, edge);
  return { x: middle.x + (edge.x - middle.x) * part, y: middle.y + (edge.y - middle.y) * part };
};

/** How far apart the corners of two tiles are at most. */
export const moved = (a: TileOnScreen, b: TileOnScreen): number =>
  Math.max(...a.vertices.map((vertex, i) => far(vertex, at(b.vertices, i))));

/** The part of a list that is there, or an error. */
export function at<T>(list: readonly T[], index: number): T {
  const item = list.at(index);
  if (item === undefined) throw new Error(`There is no number ${index}`);
  return item;
}

/** A mark in front of the tiles: its color, and the middle of each edge that it marks. */
export interface Mark {
  readonly color: string;
  readonly edges: readonly Place[];
}
export const ACCENT = 'rgb(29, 95, 209)';
export const RED = 'rgb(217, 45, 32)';
/** Free edges and their corners. */
export const GRAY = 'rgb(70, 83, 105)';

/** What the browser draws at a place: a color, however thin the line is there. */
export async function colorAt(editor: EditorPage, { x, y }: Place): Promise<string> {
  const png = await editor.page.screenshot({
    clip: { x: Math.floor(x), y: Math.floor(y), width: 1, height: 1 },
  });
  return editor.page.evaluate(async (data) => {
    const picture = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const context = new OffscreenCanvas(1, 1).getContext('2d');
    context?.drawImage(picture, 0, 0);
    const [r, g, b] = context?.getImageData(0, 0, 1, 1).data ?? [];
    return `rgb(${r}, ${g}, ${b})`;
  }, png.toString('base64'));
}

/** Takes a tile off its group, as someone does who doesn't care for its edges. */
export async function detach(editor: EditorPage, { middle }: TileOnScreen): Promise<void> {
  await editor.page.mouse.click(middle.x, middle.y);
  await editor.button('Detach this tile').click();
}

/** What some paths draw as lines, if anything. */
const linesOf = (paths: Locator): Promise<readonly Mark[]> =>
  paths.evaluateAll((all) =>
    all.flatMap((path) => {
      const { stroke } = getComputedStyle(path);
      if (stroke === 'none' || !(path instanceof SVGPathElement)) return [];
      const toWindow = path.getScreenCTM() ?? new DOMMatrix();
      const edges = [...(path.getAttribute('d') ?? '').matchAll(/M(\S+) (\S+?)L(\S+) ([^M]+)/g)].map(
        ([, ax, ay, bx, by]) => {
          const middle = new DOMPoint((Number(ax) + Number(bx)) / 2, (Number(ay) + Number(by)) / 2);
          const { x, y } = middle.matrixTransform(toWindow);
          return { x, y };
        },
      );
      return [{ color: stroke, edges }];
    }),
  );

/** What is marked on the canvas with lines. */
export const marks = (editor: EditorPage): Promise<readonly Mark[]> =>
  linesOf(editor.canvas.locator('[data-group] > path'));

/** The middle of each line that some paths draw. */
export const middlesOf = async (paths: Locator): Promise<readonly Place[]> =>
  (await linesOf(paths)).flatMap(({ edges }) => edges);

/** The cards in the palette with this name, such as "Square". If there are several, they are numbered. */
export const card = (editor: EditorPage, name: string): Locator =>
  editor.palette.getByRole('button', { name: new RegExp(`^${name}( \\d+)?, `) });

/** The tile that is drawn on a card. */
export async function drawnOn(cardButton: Locator): Promise<TileOnScreen> {
  const corners = await cardButton.locator('svg > path:first-child').evaluate((path) => {
    if (!(path instanceof SVGPathElement)) throw new Error('Not a path');
    const toWindow = path.getScreenCTM() ?? new DOMMatrix();
    return [...(path.getAttribute('d') ?? '').matchAll(/[ML](\S+?) ([^MLZ]+)/g)].map(([, x, y]) => {
      const corner = new DOMPoint(Number(x), Number(y)).matrixTransform(toWindow);
      return { x: corner.x, y: corner.y };
    });
  });
  return tileFrom(corners);
}
