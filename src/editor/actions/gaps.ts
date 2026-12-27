import { type Gap, gapAt, gapsIn } from '../../core/gap/gaps.ts';
import { apply } from '../../core/geometry/space.ts';
import { indexDesign } from '../../core/model/designIndex.ts';
import { fillGaps } from '../canvas/fillGaps.ts';
import { sceneOf } from '../canvas/scene.ts';
import { currentViewport } from '../canvas/Viewport.ts';
import { boxAround } from '../drawing/box.ts';
import { byAge } from '../store/byAge.ts';
import { type EditorState, selectionOf } from '../store/editorState.ts';
import { editorStore, newId } from '../store/editorStore.ts';
import { gapName } from '../text/names.ts';
import { announce } from '../ui/announcements.tsx';
import type { Action } from './action.ts';
import { nextPlace, type Step } from './nextPlace.ts';

const selectedGap = (state: Pick<EditorState, 'mode' | 'design'>): Gap | null => {
  const selection = selectionOf(state);
  return selection.kind === 'gap' ? gapAt(indexDesign(state.design), selection.edge) : null;
};

const allGaps = ({ design }: Pick<EditorState, 'design'>): readonly Gap[] => {
  const { index } = sceneOf(design);
  return byAge(design.groups, ({ id }) => id).flatMap(({ id }) => gapsIn(index, id));
};

const goToGap = (label: string, keys: string, step: Step): Action => ({
  label,
  keys: [keys],
  modes: ['tiles'],
  onlyOnCanvas: true,
  isEnabled: (state) => allGaps(state).length > 0,
  run: () => {
    const state = editorStore.getState();
    const gaps = allGaps(state);
    const now = selectedGap(state);
    const place = nextPlace(gaps, (gap) => gap === now, step);
    const gap = gaps[place];
    const edge = gap?.edges[0];
    if (!gap || !edge) return;
    state.raise(gap.group);
    state.select({ kind: 'gap', edge });
    const { toCanvas } = indexDesign(state.design).group(gap.group);
    const box = boxAround(gap.corners.map((corner) => apply(toCanvas, corner)));
    if (box) currentViewport()?.reveal(box);
    announce(`${gapName(gap)}, ${place + 1} of ${gaps.length}`);
  },
});

const fillSelected = (label: string, keys: string, which: 'this' | 'alike'): Action => ({
  label,
  keys: [keys],
  modes: ['tiles'],
  onlyOnCanvas: true,
  onlyOnce: true,
  isEnabled: (state) => selectedGap(state) !== null,
  run: () => {
    const gap = selectedGap(editorStore.getState());
    if (!gap) return;
    const filled = fillGaps(editorStore, gap, which, newId);
    if (filled > 0) announce(filled === 1 ? 'Filled' : `Filled ${filled} gaps`);
  },
});

export const fillGap = fillSelected('Fill with a tile', 'enter', 'this');
export const fillAlike = fillSelected('Fill all gaps of this shape', 'shift+enter', 'alike');

export const FILLING: readonly Action[] = [
  goToGap('Select the next gap', 'f', 1),
  goToGap('Select the previous gap', 'shift+f', -1),
  fillGap,
  fillAlike,
];
