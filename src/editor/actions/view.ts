import { currentViewport, PAN_STEP, ZOOM_STEP } from '../canvas/Viewport.ts';
import { shownPaper } from '../tracing/shownPaper.ts';
import type { Action } from './action.ts';

/** px that someone would drag the 3D view for what an arrow key does. */
const TURN_STEP = 25;

export const zoomIn: Action = {
  label: 'Zoom in',
  keys: ['+', '='],
  alsoInPanel: true,
  run: () => (shownPaper() ?? currentViewport())?.zoomBy(ZOOM_STEP),
};

export const zoomOut: Action = {
  label: 'Zoom out',
  keys: ['-'],
  alsoInPanel: true,
  run: () => (shownPaper() ?? currentViewport())?.zoomBy(1 / ZOOM_STEP),
};

export const zoomToFit: Action = {
  label: 'Zoom to fit',
  keys: ['0'],
  alsoInPanel: true,
  run: () => (shownPaper() ?? currentViewport())?.fit(),
};

export const zoomToActualSize: Action = {
  label: 'Zoom to 100%',
  keys: ['1'],
  modes: ['tiles', 'strips', 'adjust', 'crop'],
  alsoInPanel: true,
  run: () => currentViewport()?.showActualSize(),
};

const pan = (direction: string, x: number, y: number): Action => ({
  label: `Look further ${direction}`,
  keys: [`arrow${direction}`],
  onlyOnCanvas: true,
  run: () => {
    const paper = shownPaper();
    if (paper) paper.turnBy(-x * TURN_STEP, -y * TURN_STEP);
    else currentViewport()?.panBy(-x * PAN_STEP, -y * PAN_STEP);
  },
});

export const PANNING: readonly Action[] = [
  pan('left', -1, 0),
  pan('right', 1, 0),
  pan('up', 0, -1),
  pan('down', 0, 1),
];
