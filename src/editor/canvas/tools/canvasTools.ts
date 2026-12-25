import type { EditorStore } from '../../store/createEditorStore.ts';
import type { EditorMode } from '../../store/mode.ts';
import type { CanvasTool } from '../tool.ts';
import { tilesTool } from './tilesTool.ts';

/** What the pointer does on the canvas in each mode. */
export const canvasTools = (store: EditorStore): Readonly<Record<EditorMode['kind'], CanvasTool>> => ({
  tiles: tilesTool(store),
});
