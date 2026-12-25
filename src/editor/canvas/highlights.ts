import { useStore } from 'zustand/react';
import { createStore } from 'zustand/vanilla';
import type { GroupId } from '../../core/brand.ts';
import type { CanvasTarget } from './targets.ts';

/** hover: it reacts to a click. selected: it is selected. break: a click breaks this join. */
export type HighlightTone = 'hover' | 'selected' | 'break';

/** Something on the canvas to draw attention to. What isn't in the design any more is left out. */
export type Highlight = (CanvasTarget | { readonly kind: 'group'; readonly group: GroupId }) & {
  readonly tone: HighlightTone;
};

const store = createStore<readonly Highlight[]>(() => []);

/** Takes the place of the highlights before. The selection has its own. */
export function highlight(highlights: readonly Highlight[]): void {
  if (highlights.length > 0 || store.getState().length > 0) store.setState(highlights, true);
}

export const useHighlights = (): readonly Highlight[] => useStore(store);
