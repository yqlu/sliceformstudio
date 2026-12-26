import { defined, type GroupId, type TileDefId } from '../../core/brand.ts';
import { type Affine, compose, translation } from '../../core/geometry/space.ts';
import { norm } from '../../core/geometry/vector.ts';
import type { Design } from '../../core/model/design.ts';
import { indexDesign } from '../../core/model/designIndex.ts';
import { shapeVertices } from '../../core/model/shape.ts';
import { freePlace } from '../canvas/freePlace.ts';
import { breakEdge } from '../canvas/joinAndBreak.ts';
import { boundsOf, sceneOf } from '../canvas/scene.ts';
import { turnGroup } from '../canvas/turnGroup.ts';
import { currentViewport } from '../canvas/Viewport.ts';
import { type EditorState, selectionOf } from '../store/editorState.ts';
import { editorStore } from '../store/editorStore.ts';
import { NOTHING, type Selection } from '../store/mode.ts';
import { commandMessage, copiedTogetherMessage } from '../text/messages.ts';
import { tileNameIn } from '../text/names.ts';
import { announce } from '../ui/announcements.tsx';
import type { Action } from './action.ts';

/** px on the screen. */
const MOVE_STEP = 10;
const TURN_STEP = Math.PI / 12;

const isSelected =
  (...kinds: readonly Selection['kind'][]) =>
  (state: EditorState): boolean =>
    kinds.includes(selectionOf(state).kind);

export const copySelection: Action = {
  label: 'Copy',
  keys: ['d'],
  modes: ['tiles'],
  onlyOnce: true,
  isEnabled: isSelected('group', 'tileDef'),
  run: () => {
    const { run, say, ...state } = editorStore.getState();
    const selection = selectionOf(state);
    let others = 0;
    // What is new comes last.
    if (selection.kind === 'tileDef') {
      run({ kind: 'duplicateTileDef', def: selection.def }, ({ palette }) => ({
        kind: 'tileDef',
        def: defined(palette.at(-1), 'copy').id,
      }));
    } else if (selection.kind === 'group') {
      const { group, tile } = selection;
      const index = indexDesign(state.design);
      const position = tile && index.tile(tile).position;
      others = index.surface(group).groups.length - 1;
      run({ kind: 'copyGroup', group }, ({ groups }) => {
        const copy = defined(groups.at(-1), 'copy');
        return { kind: 'group', group: copy.id, tile: copy.tiles[position ?? 0]?.id };
      });
    }
    if (others > 0) say(copiedTogetherMessage(others));
    else announce('Copied');
  },
};

export const deleteSelection: Action = {
  label: 'Delete',
  keys: ['backspace', 'delete'],
  modes: ['tiles'],
  isEnabled: isSelected('group', 'tileDef'),
  run: () => {
    const { run, ...state } = editorStore.getState();
    const selection = selectionOf(state);
    if (selection.kind === 'group') {
      run({ kind: 'deleteGroup', group: selection.group });
      announce('Deleted');
    }
    if (selection.kind === 'tileDef') deleteTileDef(selection.def);
  },
};

/** As long as there are copies on the canvas, it only offers to show them. */
function deleteTileDef(def: TileDefId): void {
  const { run, say, design } = editorStore.getState();
  if (copiesOf(design, def).length === 0) {
    run({ kind: 'deleteTileDef', def });
    announce('Deleted');
    return;
  }
  const show = () => {
    editorStore.getState().select({ kind: 'tileDef', def });
    const box = boundsOf({ tiles: copiesOf(editorStore.getState().design, def) });
    if (box) currentViewport()?.fitTo(box);
  };
  say(commandMessage({ kind: 'tileDefInUse' }), 'error', { label: 'Show them', run: show });
}

export const breakSelection: Action = {
  label: 'Break this join',
  keys: [],
  modes: ['tiles'],
  isEnabled: isSelected('join'),
  run: () => {
    const selection = selectionOf(editorStore.getState());
    if (selection.kind !== 'join') return;
    breakEdge(editorStore, selection.edge);
    announce('Join broken');
  },
};

export const selectNothing: Action = {
  label: 'Select nothing',
  keys: ['escape'],
  modes: ['tiles'],
  isEnabled: (state) => selectionOf(state).kind !== 'none',
  run: () => editorStore.getState().select(NOTHING),
};

export const clearCanvas: Action = {
  label: 'Clear the canvas',
  keys: ['n'],
  modes: ['tiles'],
  isEnabled: ({ design }) => design.groups.length > 0,
  run: () => {
    editorStore.getState().run({ kind: 'clearCanvas' });
    announce('Canvas cleared');
  },
};

const move = (direction: string, x: number, y: number): Action => ({
  label: `Move ${direction}`,
  keys: [`arrow${direction}`],
  modes: ['tiles'],
  onlyOnCanvas: true,
  isEnabled: isSelected('group'),
  run: () => {
    changeGroup('move', ({ design }, group) => {
      const step = MOVE_STEP / (currentViewport()?.zoom ?? 1);
      return compose(translation<'canvas'>(x * step, y * step), indexDesign(design).group(group).toCanvas);
    });
    announce(`Moved ${direction}`);
  },
});

const turn = (direction: string, keys: string, angle: number): Action => ({
  label: `Turn ${direction}`,
  keys: [keys],
  modes: ['tiles'],
  onlyOnCanvas: true,
  isEnabled: isSelected('group'),
  run: () => {
    changeGroup('turn', ({ design }, group) => turnGroup(indexDesign(design), group).by(angle));
    announce(`Turned ${direction}`);
  },
});

export const turnRight = turn('right', 'r', TURN_STEP);

/** For the selected group. */
export const MOVING: readonly Action[] = [
  move('left', -1, 0),
  move('right', 1, 0),
  move('up', 0, -1),
  move('down', 0, 1),
  turnRight,
  turn('left', 'shift+r', -TURN_STEP),
];

/** However often a key repeats, it is one undo step. */
function changeGroup(
  what: string,
  placeOf: (state: EditorState, group: GroupId) => Affine<'group', 'canvas'>,
): void {
  const state = editorStore.getState();
  const selection = selectionOf(state);
  if (selection.kind !== 'group') return;
  const { group } = selection;
  state.raise(group);
  state.run(
    { kind: 'transformGroup', group, toCanvas: placeOf(state, group) },
    undefined,
    `${what} ${group}`,
  );
}

/** Puts a copy in the middle of the view, or as near as there is room for it. */
export function addToCanvas(def: TileDefId): void {
  const viewport = currentViewport();
  const { design, run } = editorStore.getState();
  if (!viewport) return;
  const tile = indexDesign(design).def(def);
  const radius = Math.max(...shapeVertices(tile.shape).map(norm));
  const { x, y } = freePlace(sceneOf(design), viewport.middle, radius);
  // The tile stays selected in the palette, where the next copy comes from. That marks the new one too.
  run({ kind: 'placeTile', def, at: translation(x, y) }, () => ({ kind: 'tileDef', def }));
  viewport.reveal({ left: x - radius, right: x + radius, top: y - radius, bottom: y + radius });
  announce(`${tileNameIn(design, tile)} added`);
}

const copiesOf = (design: Design, def: TileDefId) =>
  sceneOf(design).tiles.filter(({ placed }) => placed.def.id === def);
