import type { Action } from './action.ts';
import { newDesign, openFile, save, saveAs } from './files.ts';
import { redo, undo } from './history.ts';
import { JOINING } from './joining.ts';
import { LINES } from './lines.ts';
import { STRIPS } from './strips.ts';
import { clearCanvas, copySelection, deleteSelection, MOVING, selectNothing } from './tiles.ts';
import { leaveTool } from './tools.ts';
import { PANNING, zoomIn, zoomOut, zoomToActualSize, zoomToFit } from './view.ts';

/** All that have a shortcut. If several have the same keys, the first one that is enabled counts. */
export const ACTIONS: readonly Action[] = [
  undo,
  redo,
  newDesign,
  openFile,
  save,
  saveAs,
  copySelection,
  deleteSelection,
  clearCanvas,
  selectNothing,
  zoomIn,
  zoomOut,
  zoomToFit,
  zoomToActualSize,
  // The arrows go to other edges or lines while one waits, move the group that is selected, and otherwise move the view.
  ...JOINING,
  ...MOVING,
  ...LINES,
  ...PANNING,
  ...STRIPS,
  // After all that Escape lets go of in a tool.
  leaveTool,
];
