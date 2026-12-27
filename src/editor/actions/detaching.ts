import type { TileId } from '../../core/brand.ts';
import { seamAround } from '../../core/commands/seam.ts';
import type { Point } from '../../core/geometry/space.ts';
import { type DesignIndex, indexDesign } from '../../core/model/designIndex.ts';
import { highlight } from '../canvas/highlights.ts';
import { detachTiles } from '../canvas/joinAndBreak.ts';
import { middleOfTile } from '../canvas/scene.ts';
import { type SelectedGroup, selectedTiles, sharedDef } from '../canvas/selectedTiles.ts';
import { currentViewport } from '../canvas/Viewport.ts';
import { boxAround } from '../drawing/box.ts';
import { type EditorState, selectionOf } from '../store/editorState.ts';
import { editorStore } from '../store/editorStore.ts';
import { tileNameIn, tilesLabel } from '../text/names.ts';
import { announce } from '../ui/announcements.tsx';
import type { Action } from './action.ts';
import { nearestTo, nearestTowards } from './nearest.ts';
import { nextPlace } from './nextPlace.ts';

// Selecting tiles of the selected group with the keyboard, and taking them off.

type State = Pick<EditorState, 'mode' | 'design'>;

interface InHand {
  readonly index: DesignIndex;
  readonly selection: SelectedGroup;
  readonly tiles: readonly TileId[];
}

/** null if no group is selected that has several tiles. */
function inHand(state: State): InHand | null {
  const selection = selectionOf(state);
  if (selection.kind !== 'group') return null;
  const index = indexDesign(state.design);
  const { tiles = [] } = selection;
  return index.tiles(selection.group).length > 1 ? { index, selection, tiles } : null;
}

const hasTiles = (state: State): boolean => Boolean(inHand(state)?.tiles.length);

/** Whether some of its tiles are selected, but not all. */
const canDetach = (state: State): boolean => {
  const now = inHand(state);
  return now !== null && now.tiles.length > 0 && seamAround(now.index, now.tiles) !== null;
};

function selectTiles({ index, selection }: InHand, tiles: readonly TileId[], said: string): void {
  editorStore.getState().select({ ...selection, tiles });
  const last = tiles.at(-1);
  const box = last && boxAround([middleOfTile(index, last)]);
  if (box) currentViewport()?.reveal(box);
  announce(said);
}

const nameOf = ({ index }: InHand, tile: TileId): string => tileNameIn(index.design, index.tile(tile).def);

const nextTile: Action = {
  label: 'Select the next tile of the group',
  keys: ['t'],
  modes: ['tiles'],
  onlyOnCanvas: true,
  isEnabled: (state) => inHand(state) !== null,
  run: () => {
    const now = inHand(editorStore.getState());
    if (!now) return;
    const all = now.index.tiles(now.selection.group).map(({ id }) => id);
    const place = nextPlace(all, (tile) => tile === now.tiles.at(-1), 1);
    const next = all[place];
    if (next) selectTiles(now, [next], `${nameOf(now, next)}, tile ${place + 1} of ${all.length}`);
  },
};

const placeOf =
  ({ index }: InHand) =>
  (tile: TileId): Point<'canvas'> =>
    middleOfTile(index, tile);
const others = ({ index, selection, tiles }: InHand): readonly TileId[] =>
  index.tiles(selection.group).flatMap(({ id }) => (tiles.includes(id) ? [] : [id]));

const oneMoreTile: Action = {
  label: 'Select one more tile',
  keys: ['shift+t'],
  modes: ['tiles'],
  onlyOnCanvas: true,
  isEnabled: hasTiles,
  run: () => {
    const now = inHand(editorStore.getState());
    const last = now?.tiles.at(-1);
    if (!now || !last) return;
    const next = nearestTo(others(now), placeOf(now), placeOf(now)(last));
    if (next)
      selectTiles(now, [...now.tiles, next], `${nameOf(now, next)}, ${now.tiles.length + 1} selected`);
  },
};

const moveLast = (direction: string, x: number, y: number): Action => ({
  label: `Go ${direction} from the last selected tile`,
  keys: [`shift+arrow${direction}`],
  modes: ['tiles'],
  onlyOnCanvas: true,
  isEnabled: hasTiles,
  run: () => {
    const now = inHand(editorStore.getState());
    const last = now?.tiles.at(-1);
    if (!now || !last) return;
    const next = nearestTowards(others(now), placeOf(now), placeOf(now)(last), { x, y });
    if (next) selectTiles(now, [...now.tiles.slice(0, -1), next], nameOf(now, next));
  },
});

/** For fingers. */
export const selectSeveral: Action = {
  label: 'Select several',
  keys: [],
  modes: ['tiles'],
  isEnabled: hasTiles,
  run: () => {
    const { select, ...state } = editorStore.getState();
    const selection = selectionOf(state);
    if (selection.kind === 'group') select({ ...selection, isSeveral: !selection.isSeveral });
  },
};

export const detach: Action = {
  label: 'Detach',
  keys: ['enter'],
  modes: ['tiles'],
  onlyOnCanvas: true,
  onlyOnce: true,
  isEnabled: canDetach,
  run: () => {
    const now = inHand(editorStore.getState());
    const border = now && seamAround(now.index, now.tiles);
    if (!border) return;
    const def = sharedDef(selectedTiles(now.index, now.selection));
    const what = tilesLabel(now.index.design, now.tiles.length, def);
    // The button that showed it is gone.
    highlight(null);
    detachTiles(editorStore, now.selection.group, now.tiles, border);
    announce(`${what} detached`);
  },
};

export const DETACHING: readonly Action[] = [
  nextTile,
  oneMoreTile,
  moveLast('left', -1, 0),
  moveLast('right', 1, 0),
  moveLast('up', 0, -1),
  moveLast('down', 0, 1),
  detach,
];
