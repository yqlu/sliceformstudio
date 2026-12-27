import type { GroupId } from '../../core/brand.ts';
import type { Seam } from '../../core/commands/seam.ts';
import { sortedBy } from '../../core/geometry/numeric.ts';
import { placeLine } from '../../core/geometry/segment.ts';
import type { Point } from '../../core/geometry/space.ts';
import { distance, midpoint, subtract } from '../../core/geometry/vector.ts';
import type { EdgeRef } from '../../core/model/design.ts';
import { type DesignIndex, edgeInGroup, indexDesign } from '../../core/model/designIndex.ts';
import { breakSeam } from '../canvas/joinAndBreak.ts';
import { seamOf } from '../canvas/seams.ts';
import { turnGroup } from '../canvas/turnGroup.ts';
import { currentViewport } from '../canvas/Viewport.ts';
import { boxAround } from '../drawing/box.ts';
import { type EditorState, selectionOf } from '../store/editorState.ts';
import { editorStore } from '../store/editorStore.ts';
import { seamLabel } from '../text/names.ts';
import { announce } from '../ui/announcements.tsx';
import type { Action } from './action.ts';

// Breaking along a seam with the keyboard: begin one, move its last edge with the arrow keys, and press Enter.

interface Picking {
  readonly index: DesignIndex;
  readonly group: GroupId;
  readonly picked: readonly EdgeRef[];
}

function pickingIn(state: Pick<EditorState, 'mode' | 'design'>): Picking | null {
  const selection = selectionOf(state);
  return selection.kind === 'seam' ? { ...selection, index: indexDesign(state.design) } : null;
}

const seamIn = (state: Pick<EditorState, 'mode' | 'design'>): Seam | null => {
  const now = pickingIn(state);
  return now && seamOf(now.index, now.picked);
};

/** The group that a seam could begin in, and what of it is picked already. */
function beginning(state: Pick<EditorState, 'mode' | 'design'>): Picking | null {
  const selection = selectionOf(state);
  const index = indexDesign(state.design);
  if (selection.kind === 'group') return { index, group: selection.group, picked: [] };
  if (selection.kind !== 'join' || index.partner(selection.edge)?.isLink !== false) return null;
  return { index, group: index.tile(selection.edge.tile).group.id, picked: [selection.edge] };
}

const middleOf = ({ index, group }: Picking, edge: EdgeRef): Point<'canvas'> =>
  midpoint(placeLine(index.group(group).toCanvas, edgeInGroup(index, edge)));

/** Joined edges that aren't picked, except as the last one, by how far they are from a place. */
function othersNear(now: Picking, place: Point<'canvas'>): readonly EdgeRef[] {
  const { index, group, picked } = now;
  const isPicked = ({ tile, edge }: EdgeRef) =>
    picked.some((one) => {
      const partner = index.partner(one)?.edge;
      return [one, partner].some((end) => end?.tile === tile && end.edge === edge);
    });
  const others = index.joins(group).flatMap(({ a }) => (isPicked(a) ? [] : [a]));
  return sortedBy(others, (edge) => distance(middleOf(now, edge), place));
}

function pick(now: Picking, picked: readonly EdgeRef[]): void {
  const { index, group } = now;
  editorStore.getState().select({ kind: 'seam', group, picked });
  const last = picked.at(-1);
  const box = last && boxAround([middleOf(now, last)]);
  if (box) currentViewport()?.reveal(box);
  announce(seamLabel(picked.length, seamOf(index, picked)));
}

export const beginSeam: Action = {
  label: 'Break along a seam',
  keys: ['b'],
  modes: ['tiles'],
  onlyOnCanvas: true,
  isEnabled: (state) => {
    const now = beginning(state);
    return now !== null && now.index.joins(now.group).length > 0;
  },
  run: () => {
    const now = beginning(editorStore.getState());
    if (now) pick(now, now.picked);
  },
};

const pickAnother: Action = {
  label: 'Pick another edge for the seam',
  keys: ['b'],
  modes: ['tiles'],
  onlyOnCanvas: true,
  isEnabled: (state) => pickingIn(state) !== null,
  run: () => {
    const now = pickingIn(editorStore.getState());
    if (!now) return;
    const last = now.picked.at(-1);
    const [next] = othersNear(now, last ? middleOf(now, last) : turnGroup(now.index, now.group).pivot);
    if (next) pick(now, [...now.picked, next]);
  },
};

/** The first one is in the middle of the group. */
const moveLast = (direction: string, x: number, y: number): Action => ({
  label: `Move the last edge of the seam ${direction}`,
  keys: [`arrow${direction}`],
  modes: ['tiles'],
  onlyOnCanvas: true,
  isEnabled: (state) => pickingIn(state) !== null,
  run: () => {
    const now = pickingIn(editorStore.getState());
    const last = now?.picked.at(-1);
    if (!now) return;
    if (!last) {
      pickAnother.run();
      return;
    }
    const from = middleOf(now, last);
    const ahead = othersNear(now, from).flatMap((edge) => {
      const way = subtract(middleOf(now, edge), from);
      const [along, aside] = [way.x * x + way.y * y, Math.abs(way.x * y) + Math.abs(way.y * x)];
      return along > 1 && aside <= along ? [{ edge, far: along + 2 * aside }] : [];
    });
    const [next] = sortedBy(ahead, ({ far }) => far);
    if (next) pick(now, [...now.picked.slice(0, -1), next.edge]);
  },
});

const letGoOfLast: Action = {
  label: 'Let go of the last edge of the seam',
  keys: ['backspace', 'delete'],
  modes: ['tiles'],
  onlyOnCanvas: true,
  isEnabled: (state) => (pickingIn(state)?.picked.length ?? 0) > 0,
  run: () => {
    const now = pickingIn(editorStore.getState());
    if (now) pick(now, now.picked.slice(0, -1));
  },
};

export const breakPicked: Action = {
  label: 'Break',
  keys: ['enter'],
  modes: ['tiles'],
  onlyOnCanvas: true,
  onlyOnce: true,
  isEnabled: (state) => seamIn(state) !== null,
  run: () => {
    const state = editorStore.getState();
    const [now, seam] = [pickingIn(state), seamIn(state)];
    if (!now || !seam) return;
    breakSeam(editorStore, now.group, seam);
    announce(`Broken into ${seam.parts.length} groups`);
  },
};

export const SEAMS: readonly Action[] = [
  beginSeam,
  pickAnother,
  moveLast('left', -1, 0),
  moveLast('right', 1, 0),
  moveLast('up', 0, -1),
  moveLast('down', 0, 1),
  letGoOfLast,
  breakPicked,
];
