import type { Action } from './action.ts';
import { newDesign, openFile, save } from './files.ts';
import { redo, undo } from './history.ts';
import { PANNING, zoomIn, zoomOut, zoomToActualSize, zoomToFit } from './view.ts';

/** All that have a shortcut. If several have the same keys, the first one that is enabled counts. */
export const ACTIONS: readonly Action[] = [
  undo,
  redo,
  newDesign,
  openFile,
  save,
  zoomIn,
  zoomOut,
  zoomToFit,
  zoomToActualSize,
  ...PANNING,
];
