import type { Action } from './action.ts';
import { CROPPING } from './cropping.ts';
import { DETACHING } from './detaching.ts';
import { newDesign, openFile, save, saveAs } from './files.ts';
import { FILLING } from './gaps.ts';
import { redo, undo } from './history.ts';
import { JOINING } from './joining.ts';
import { LINES } from './lines.ts';
import { putBack } from './paper.ts';
import { SEAMS } from './seams.ts';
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
  // The arrows go on from a place or a line in the tools, go to other edges while one waits or a seam is picked, move the group
  // that is selected, and otherwise move the view.
  ...CROPPING,
  ...LINES,
  ...JOINING,
  ...FILLING,
  ...SEAMS,
  ...DETACHING,
  ...MOVING,
  ...PANNING,
  ...STRIPS,
  putBack,
  // After all that Escape lets go of in a tool.
  leaveTool,
];
