import type { EditorStore } from '../../store/createEditorStore.ts';
import type { ModeKind } from '../../store/mode.ts';
import type { CanvasTool } from '../tool.ts';
import { stripsTool } from './stripsTool.ts';
import { tilesTool } from './tilesTool.ts';

/** What the pointer does on the canvas in each mode. */
export const canvasTools = (store: EditorStore): Readonly<Record<ModeKind, CanvasTool>> => ({
  tiles: tilesTool(store),
  strips: stripsTool(store),
});
