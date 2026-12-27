import type { EditorPage, Place, TileOnScreen } from './editorPage.ts';
import { MotifPanel } from './motifPanel.ts';
import { cornersOf, type StripOnScreen, stripsOf } from './strips.ts';
import { at, card, drawnOn } from './tileParts.ts';

// What people do in the tutorial. Its browser test and its pictures share this, so both have the same design.

/** Who drags: a test at once, or the hand in a clip, as slowly as people can follow. */
interface Mover {
  drag(from: Place, to: Place): Promise<void>;
}

const [RIGHT, DOWN_LEFT, LEFT] = [0, 135, 180];
/** The edge of a tile that is furthest to one side. In degrees, clockwise from the right. */
export function edgeTowards({ middle, edges }: TileOnScreen, degrees: number): Place {
  const angle = (degrees * Math.PI) / 180;
  const reach = ({ x, y }: Place) => (x - middle.x) * Math.cos(angle) + (y - middle.y) * Math.sin(angle);
  return edges.reduce((best, edge) => (reach(edge) > reach(best) ? edge : best));
}

/** The octagons at the left of the tiling, from top to bottom. */
export async function firstColumn(editor: EditorPage): Promise<readonly TileOnScreen[]> {
  const octagons = (await editor.groups())
    .filter(({ length }) => length > 1)
    .flat()
    .filter(({ vertices }) => vertices.length === 8);
  const left = Math.min(...octagons.map(({ middle }) => middle.x));
  return octagons.filter(({ middle }) => middle.x < left + 1).sort((a, b) => a.middle.y - b.middle.y);
}

/** Step 2: an octagon and a square, between the palette and the tiling. */
export async function takeTilesOut(editor: EditorPage, by: Mover = editor): Promise<void> {
  const [{ x: start }, { left, top, bottom }] = [await editor.canvasBox(), await editor.bounds()];
  const place = (down: number): Place => ({ x: (start + left) / 2, y: top + (bottom - top) * down });
  await by.drag((await drawnOn(card(editor, 'Octagon'))).middle, place(0.35));
  await by.drag((await drawnOn(card(editor, 'Square'))).middle, place(0.7));
}

/** Step 3: joins these two. `column` is the first one as it was before. */
export async function joinLooseTiles(
  editor: EditorPage,
  column: readonly TileOnScreen[],
  by: Mover = editor,
): Promise<void> {
  const loose = async (sides: number) => {
    const alone = (await editor.groups()).filter(({ length }) => length === 1).flat();
    return at(
      alone.filter(({ vertices }) => vertices.length === sides),
      0,
    );
  };
  await by.drag(edgeTowards(await loose(8), RIGHT), edgeTowards(at(column, 0), LEFT));
  await by.drag(edgeTowards(await loose(4), RIGHT), edgeTowards(at(column, 0), DOWN_LEFT));
}

/** Step 3: fills the new column with tiles that come straight from the palette. */
export async function joinFromPalette(
  editor: EditorPage,
  column: readonly TileOnScreen[],
  by: Mover = editor,
): Promise<void> {
  const join = async (name: string, to: Place) =>
    by.drag(edgeTowards(await drawnOn(card(editor, name)), RIGHT), to);
  await join('Octagon', edgeTowards(at(column, 1), LEFT));
  await join('Square', edgeTowards(at(column, 1), DOWN_LEFT));
  await join('Octagon', edgeTowards(at(column, 2), LEFT));
}

/** Step 3 as a whole. */
export async function addColumn(editor: EditorPage, by: Mover = editor): Promise<void> {
  const column = await firstColumn(editor);
  await joinLooseTiles(editor, column, by);
  await joinFromPalette(editor, column, by);
}

/** Step 5, up to Apply: straight lines in the octagons. */
export async function setOctagon(editor: EditorPage): Promise<void> {
  const panel = new MotifPanel(editor);
  await editor.button('Edit the motif of the octagon').click();
  await panel.type('Angle', 67.5);
  await panel.type('Depth', 3);
}
/** Step 5, up to Apply: squares that go on with these lines. */
export async function setSquare(editor: EditorPage): Promise<void> {
  await editor.button('Edit the motif of the square').click();
  await new MotifPanel(editor).motif('Inferred').click();
}

/** Step 7: the strips of each of the two colors. */
export async function stripsByDirection(editor: EditorPage) {
  const [sideways, upright]: [StripOnScreen[], StripOnScreen[]] = [[], []];
  for (const strip of await stripsOf(editor)) {
    const corners = await cornersOf(editor, strip.key);
    const span = (values: readonly number[]) => Math.max(...values) - Math.min(...values);
    const isWide = span(corners.map(({ x }) => x)) > span(corners.map(({ y }) => y));
    (isWide ? sideways : upright).push(strip);
  }
  return { sideways, upright };
}
