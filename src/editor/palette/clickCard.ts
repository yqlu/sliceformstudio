import { type EdgeIndex, edgeIndex } from '../../core/brand.ts';
import { joinProblem } from '../../core/commands/joinEdges.ts';
import { indexDesign } from '../../core/model/designIndex.ts';
import { shapeEdges } from '../../core/model/shape.ts';
import type { TileDef } from '../../core/model/tile.ts';
import { type EditorState, selectionOf } from '../store/editorState.ts';
import { editorStore } from '../store/editorStore.ts';
import { NOTHING } from '../store/mode.ts';

/** `edge` is null for a click on the tile itself. */
export function clickCard({ id: def }: TileDef, edge: EdgeIndex | null): void {
  const { select, run, ...state } = editorStore.getState();
  const selection = selectionOf(state);
  if (edge === null) {
    select({ kind: 'tileDef', def });
  } else if (selection.kind === 'edge') {
    run({ kind: 'joinEdges', fixed: selection.edge, moving: { def, edge }, planar: true }, () => NOTHING);
  } else if (selection.kind === 'paletteEdge' && selection.def === def && selection.edge === edge) {
    select(NOTHING);
  } else {
    select({ kind: 'paletteEdge', def, edge });
  }
}

/** The edges of a tile in the palette that the waiting edge on the canvas can be joined to. */
export function fittingEdges(state: EditorState, { id: def, shape }: TileDef): readonly EdgeIndex[] {
  const selection = selectionOf(state);
  if (selection.kind !== 'edge') return [];
  const index = indexDesign(state.design);
  return shapeEdges(shape)
    .map((_, i, { length }) => edgeIndex(i, length))
    .filter((edge) => !joinProblem(index, { fixed: selection.edge, moving: { def, edge }, planar: true }));
}
