import { currentViewport } from '../canvas/Viewport.ts';
import { editorStore } from '../store/editorStore.ts';
import type { ModeKind } from '../store/mode.ts';
import type { Action } from './action.ts';

/**
 * The keyboard goes to the canvas, because what had it before goes away with its column, and all work begins there. If nothing
 * had it, keys are for the canvas anyway, and browsers would show a frame around that although nobody uses the keyboard.
 */
function goTo(mode: ModeKind): void {
  const viewport = currentViewport();
  const hasKeyboard = viewport && document.activeElement !== document.body;
  editorStore.getState().setMode(mode);
  if (hasKeyboard) viewport.focus();
}

export const openTool = (tool: 'adjust' | 'crop'): void => goTo(tool);

export const leaveTool: Action = {
  label: 'Done',
  keys: ['escape'],
  modes: ['adjust', 'crop'],
  run: () => goTo('tiles'),
};
