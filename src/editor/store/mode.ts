import { assertNever, type EdgeIndex, type GroupId, type TileDefId } from '../../core/brand.ts';
import type { Design, EdgeRef } from '../../core/model/design.ts';
import { indexDesign } from '../../core/model/designIndex.ts';
import { shapeEdges } from '../../core/model/shape.ts';

/** What copy, delete and join work on. */
export type Selection =
  | { readonly kind: 'none' }
  | { readonly kind: 'tileDef'; readonly def: TileDefId }
  | { readonly kind: 'group'; readonly group: GroupId }
  /** A free edge on the canvas, waiting for the one to join it to. */
  | { readonly kind: 'edge'; readonly edge: EdgeRef }
  | { readonly kind: 'paletteEdge'; readonly def: TileDefId; readonly edge: EdgeIndex };

/** What the canvas is used for. Each mode has its own state here and its own tool in canvas/tools. */
export type EditorMode = { readonly kind: 'tiles'; readonly selection: Selection };

export const NOTHING: Selection = { kind: 'none' };

/** The same selection, or nothing if what it points at isn't in the design. */
export function keepSelection(selection: Selection, design: Design): Selection {
  return pointsAtSomething(selection, design) ? selection : NOTHING;
}

export const withSelection = (mode: EditorMode, selection: Selection, design: Design): EditorMode => ({
  ...mode,
  selection: keepSelection(selection, design),
});

function pointsAtSomething(selection: Selection, design: Design): boolean {
  const index = indexDesign(design);
  switch (selection.kind) {
    case 'none':
      return true;
    case 'tileDef':
      return index.hasDef(selection.def);
    case 'group':
      return index.hasGroup(selection.group);
    case 'edge': {
      const { tile, edge } = selection.edge;
      if (!index.hasTile(tile)) return false;
      const exists = shapeEdges(index.tile(tile).def.shape)[edge] !== undefined;
      return exists && !index.partner(selection.edge);
    }
    case 'paletteEdge':
      return (
        index.hasDef(selection.def) &&
        shapeEdges(index.def(selection.def).shape)[selection.edge] !== undefined
      );
    default:
      return assertNever(selection);
  }
}
