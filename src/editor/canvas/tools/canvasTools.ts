import type { EditorStore } from '../../store/createEditorStore.ts';
import type { ModeKind } from '../../store/mode.ts';
import type { CanvasTool } from '../tool.ts';
import { adjustTool } from './adjustTool.ts';
import { cropTool } from './cropTool.ts';
import { stripsTool } from './stripsTool.ts';
import { tilesTool } from './tilesTool.ts';

/** What the pointer does on the canvas in each mode. */
export const canvasTools = (store: EditorStore): Readonly<Record<ModeKind, CanvasTool>> => ({
  tiles: tilesTool(store),
  strips: stripsTool(store),
  // The 3D view lies on the canvas and has the pointer for itself.
  paper: { hover: () => 'pan', press: () => ({}) },
  adjust: adjustTool(store),
  crop: cropTool(store),
});
