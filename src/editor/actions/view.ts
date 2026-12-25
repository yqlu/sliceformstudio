import { currentViewport } from '../canvas/Viewport.ts';
import type { Action } from './action.ts';

const ZOOM_STEP = 1.4;
/** px on the screen. */
const PAN_STEP = 80;

export const zoomIn: Action = {
  label: 'Zoom in',
  keys: ['+', '='],
  alsoInPanel: true,
  run: () => currentViewport()?.zoomBy(ZOOM_STEP),
};

export const zoomOut: Action = {
  label: 'Zoom out',
  keys: ['-'],
  alsoInPanel: true,
  run: () => currentViewport()?.zoomBy(1 / ZOOM_STEP),
};

export const zoomToFit: Action = {
  label: 'Zoom to fit',
  keys: ['0'],
  alsoInPanel: true,
  run: () => currentViewport()?.fit(),
};

export const zoomToActualSize: Action = {
  label: 'Zoom to 100%',
  keys: ['1'],
  alsoInPanel: true,
  run: () => currentViewport()?.showActualSize(),
};

const pan = (direction: string, x: number, y: number): Action => ({
  label: `Look further ${direction}`,
  keys: [`arrow${direction}`],
  onlyOnCanvas: true,
  run: () => currentViewport()?.panBy(-x * PAN_STEP, -y * PAN_STEP),
});

export const PANNING: readonly Action[] = [
  pan('left', -1, 0),
  pan('right', 1, 0),
  pan('up', 0, -1),
  pan('down', 0, 1),
];
