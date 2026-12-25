import { assertNever, type EdgeIndex, type GroupId, type TileDefId, type TileId } from '../../core/brand.ts';
import { defHasEdge, hasEdge } from '../../core/commands/edges.ts';
import type { Design, EdgeRef } from '../../core/model/design.ts';
import { indexDesign } from '../../core/model/designIndex.ts';
import type { StripRef } from '../../core/trace/recolor.ts';

/** What copy, delete and join work on. */
export type Selection =
  | { readonly kind: 'none' }
  | { readonly kind: 'tileDef'; readonly def: TileDefId }
  | {
      readonly kind: 'group';
      readonly group: GroupId;
      /** The one that was clicked or placed, if it is about one of them. */
      readonly tile?: TileId | undefined;
    }
  /** A free edge on the canvas, waiting for the one to join it to. */
  | {
      readonly kind: 'edge';
      readonly edge: EdgeRef;
      /** The one that the keyboard went to. The mouse and fingers need no such step. */
      readonly onto?: EdgeRef;
    }
  /** A joined edge that someone touched. A finger has to touch it twice to break the join. */
  | { readonly kind: 'join'; readonly edge: EdgeRef }
  | { readonly kind: 'paletteEdge'; readonly def: TileDefId; readonly edge: EdgeIndex };

/** What the canvas is used for. Each mode has its own state here and its own tool in canvas/tools. */
export type EditorMode =
  /** Placing and joining tiles. */
  | { readonly kind: 'tiles'; readonly selection: Selection }
  /** Looking at the strips of paper that the strands make, and painting them. */
  | {
      readonly kind: 'strips';
      /** The one that the keyboard went to. The mouse and fingers need no such step. */
      readonly picked: StripRef | null;
    };

export type ModeKind = EditorMode['kind'];

export const NOTHING: Selection = { kind: 'none' };

/** The same selection, or nothing if what it points at isn't in the design. */
export function keepSelection(selection: Selection, design: Design): Selection {
  return pointsAtSomething(selection, design) ? selection : NOTHING;
}

/** What is left of a mode when `after` takes the place of `before`. */
export const afterChange = (mode: EditorMode, before: Design, after: Design): EditorMode =>
  mode.kind === 'strips' && mode.picked && !hasSameStrips(before, after) ? { ...mode, picked: null } : mode;

/** Strips have other numbers as soon as anything is different that they run through. */
const hasSameStrips = (a: Design, b: Design): boolean =>
  a.palette === b.palette && a.groups === b.groups && a.links === b.links && a.crop === b.crop;

/** Only tiles can be selected, so nothing happens in another mode. */
export const withSelection = (mode: EditorMode, selection: Selection, design: Design): EditorMode =>
  mode.kind === 'tiles' ? { ...mode, selection: keepSelection(selection, design) } : mode;

/** As it is when someone goes there. */
export function startOf(kind: ModeKind): EditorMode {
  switch (kind) {
    case 'tiles':
      return { kind, selection: NOTHING };
    case 'strips':
      return { kind, picked: null };
    default:
      return assertNever(kind);
  }
}

function pointsAtSomething(selection: Selection, design: Design): boolean {
  const index = indexDesign(design);
  switch (selection.kind) {
    case 'none':
      return true;
    case 'tileDef':
      return index.hasDef(selection.def);
    case 'group': {
      const { group, tile } = selection;
      return index.hasGroup(group) && (!tile || (index.hasTile(tile) && index.tile(tile).group.id === group));
    }
    case 'edge': {
      const isFree = (edge: EdgeRef) => hasEdge(index, edge) && !index.partner(edge);
      return isFree(selection.edge) && (!selection.onto || isFree(selection.onto));
    }
    case 'join':
      return index.partner(selection.edge) !== undefined;
    case 'paletteEdge':
      return defHasEdge(index, selection.def, selection.edge);
    default:
      return assertNever(selection);
  }
}
