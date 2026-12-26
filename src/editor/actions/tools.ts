import { currentViewport } from '../canvas/Viewport.ts';
import { editorStore } from '../store/editorStore.ts';
import type { ModeKind } from '../store/mode.ts';
import type { Action } from './action.ts';

/** The keyboard goes to the canvas, because what had it before goes away with its column, and all work begins there. */
function goTo(mode: ModeKind): void {
  editorStore.getState().setMode(mode);
  currentViewport()?.focus();
}

export const openTool = (tool: 'adjust' | 'crop'): void => goTo(tool);

export const leaveTool: Action = {
  label: 'Done',
  keys: ['escape'],
  modes: ['adjust', 'crop'],
  run: () => goTo('tiles'),
};
