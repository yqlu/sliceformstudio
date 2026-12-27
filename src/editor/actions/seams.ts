import type { GroupId } from '../../core/brand.ts';
import type { Cut, Seam } from '../../core/commands/seam.ts';
import { placeLine } from '../../core/geometry/segment.ts';
import type { Point } from '../../core/geometry/space.ts';
import { midpoint } from '../../core/geometry/vector.ts';
import type { EdgeRef } from '../../core/model/design.ts';
import { type DesignIndex, edgeInGroup, indexDesign } from '../../core/model/designIndex.ts';
import { breakSeam } from '../canvas/joinAndBreak.ts';
import { middleOfTile } from '../canvas/scene.ts';
import { isSameJoin, seamOf } from '../canvas/seams.ts';
import { turnGroup } from '../canvas/turnGroup.ts';
import { currentViewport } from '../canvas/Viewport.ts';
import { boxAround } from '../drawing/box.ts';
import { type EditorState, selectionOf } from '../store/editorState.ts';
import { editorStore } from '../store/editorStore.ts';
import { seamLabel } from '../text/names.ts';
import { announce } from '../ui/announcements.tsx';
import type { Action } from './action.ts';
import { nearestTo, nearestTowards } from './nearest.ts';

// Splitting a group with the keyboard: pick a joined edge, move it with the arrow keys, pick others, and press Enter.

type State = Pick<EditorState, 'mode' | 'design'>;

/** The group that someone splits, or that is selected. */
interface InHand {
  readonly index: DesignIndex;
  readonly group: GroupId;
  readonly cut: Cut;
  /** Where to look for the first edge. */
  readonly start: Point<'canvas'>;
}

function inHand(state: State): InHand | null {
  const selection = selectionOf(state);
  if (selection.kind !== 'seam' && selection.kind !== 'group') return null;
  const { group } = selection;
  const index = indexDesign(state.design);
  const tile = selection.kind === 'group' ? selection.tiles?.at(-1) : undefined;
  const start = tile ? middleOfTile(index, tile) : turnGroup(index, group).pivot;
  return { index, group, cut: selection.kind === 'seam' ? selection.cut : { edges: [] }, start };
}

function seamInHand(state: State): Seam | null {
  const selection = selectionOf(state);
  return selection.kind === 'seam' ? seamOf(indexDesign(state.design), selection.cut) : null;
}

const middleOf = ({ index, group }: InHand, edge: EdgeRef): Point<'canvas'> =>
  midpoint(placeLine(index.group(group).toCanvas, edgeInGroup(index, edge)));

/** Where the last edge is that was picked. */
function lastPlace(now: InHand): Point<'canvas'> {
  const last = now.cut.edges.at(-1);
  return last ? middleOf(now, last) : now.start;
}

/** Joined edges that aren't picked, each by one of its tiles. */
const freeEdges = ({ index, group, cut }: InHand): readonly EdgeRef[] =>
  index
    .joins(group)
    .map(({ a }) => a)
    .filter((edge) => !cut.edges.some((other) => isSameJoin(index, other, edge)));

function pick(now: InHand, cut: Cut): void {
  const { index, group } = now;
  editorStore.getState().select({ kind: 'seam', group, cut });
  const box = boxAround([lastPlace({ ...now, cut })]);
  if (box) currentViewport()?.reveal(box);
  announce(seamLabel(seamOf(index, cut)));
}

const pickEdge: Action = {
  label: 'Pick a joined edge to cut along',
  keys: ['b'],
  modes: ['tiles'],
  onlyOnCanvas: true,
  isEnabled: (state) => {
    const now = inHand(state);
    return now !== null && now.index.joins(now.group).length > 0;
  },
  run: () => {
    const now = inHand(editorStore.getState());
    const next = now && nearestTo(freeEdges(now), (edge) => middleOf(now, edge), lastPlace(now));
    if (next) pick(now, { ...now.cut, edges: [...now.cut.edges, next] });
  },
};

const moveLast = (direction: string, x: number, y: number): Action => ({
  label: `Move the last picked edge ${direction}`,
  keys: [`arrow${direction}`],
  modes: ['tiles'],
  onlyOnCanvas: true,
  isEnabled: (state) => selectionOf(state).kind === 'seam',
  run: () => {
    const now = inHand(editorStore.getState());
    const next =
      now && nearestTowards(freeEdges(now), (edge) => middleOf(now, edge), lastPlace(now), { x, y });
    if (next) pick(now, { ...now.cut, edges: [...now.cut.edges.slice(0, -1), next] });
  },
});

const letGoOfLast: Action = {
  label: 'Let go of the last picked edge',
  keys: ['backspace', 'delete'],
  modes: ['tiles'],
  onlyOnCanvas: true,
  isEnabled: (state) => selectionOf(state).kind === 'seam',
  run: () => {
    const now = inHand(editorStore.getState());
    if (!now) return;
    const { group, cut } = now;
    if (cut.edges.length > 1) pick(now, { ...cut, edges: cut.edges.slice(0, -1) });
    else editorStore.getState().select({ kind: 'group', group });
  },
};

export const switchShape: Action = {
  label: 'Close the loop, or run to the outline',
  keys: ['l'],
  modes: ['tiles'],
  onlyOnCanvas: true,
  isEnabled: (state) => Boolean(seamInHand(state)?.shape),
  run: () => {
    const state = editorStore.getState();
    const now = inHand(state);
    const shape = seamInHand(state)?.shape;
    if (now && shape) pick(now, { ...now.cut, shape: shape === 'loop' ? 'across' : 'loop' });
  },
};

export const breakPicked: Action = {
  label: 'Split the group',
  keys: ['enter'],
  modes: ['tiles'],
  onlyOnCanvas: true,
  onlyOnce: true,
  isEnabled: (state) => seamInHand(state) !== null,
  run: () => {
    const state = editorStore.getState();
    const [now, seam] = [inHand(state), seamInHand(state)];
    if (!now || !seam) return;
    breakSeam(editorStore, now.group, seam);
    announce(`Split into ${seam.parts.length} groups`);
  },
};

export const SEAMS: readonly Action[] = [
  pickEdge,
  moveLast('left', -1, 0),
  moveLast('right', 1, 0),
  moveLast('up', 0, -1),
  moveLast('down', 0, 1),
  letGoOfLast,
  switchShape,
  breakPicked,
];
