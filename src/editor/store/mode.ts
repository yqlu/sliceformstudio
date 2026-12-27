import { assertNever, type EdgeIndex, type GroupId, type TileDefId, type TileId } from '../../core/brand.ts';
import { defHasEdge, hasEdge } from '../../core/commands/edges.ts';
import { gapAt } from '../../core/gap/gaps.ts';
import type { Point } from '../../core/geometry/space.ts';
import type { Design, EdgeRef, Group } from '../../core/model/design.ts';
import { indexDesign } from '../../core/model/designIndex.ts';
import { lineIn, type PickedLine } from '../../core/optimize/relation.ts';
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
  /** An area that a group encloses, by one of the edges around it. */
  | { readonly kind: 'gap'; readonly edge: EdgeRef }
  /** Someone picks where to split a group. */
  | {
      readonly kind: 'seam';
      readonly group: GroupId;
      /** Joined edges that the seam has to run through, in the order in which they were picked. */
      readonly picked: readonly EdgeRef[];
    }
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
    }
  /** Making lines of the motifs fit each other. */
  | (LinePick & { readonly kind: 'adjust' })
  /** Choosing what is kept of a group. */
  | (CropPlace & { readonly kind: 'crop' });

/** Where the tool for crops is. */
export interface CropPlace {
  readonly group: GroupId;
  /** The place that the keyboard went to. The mouse and fingers need no such step. */
  readonly at: Point<'group'> | null;
}

export type ModeKind = EditorMode['kind'];

/** What someone works on while adjusting lines. */
export interface LinePick {
  /** At most two. The first one stays, and the second one follows. */
  readonly picked: readonly PickedLine[];
  /** The relation in the list that is open, by its id. None while lines are picked. */
  readonly open: number | null;
  /** What the keyboard went to. The mouse and fingers need no such step. */
  readonly at: PlaceOfKeys | null;
}
export type PlaceOfKeys =
  | { readonly kind: 'line'; readonly line: PickedLine }
  /** A point or an end on the lines that someone works on, by its place among those. */
  | { readonly kind: 'spot'; readonly spot: number };
export const NO_LINES: LinePick = { picked: [], open: null, at: null };

/** What the canvas shows in each mode. The tools for lines and crops work on tiles, and need some. */
export const SHOWN_IN = {
  tiles: 'tiles',
  strips: 'strips',
  adjust: 'tiles',
  crop: 'tiles',
} as const satisfies Readonly<Record<ModeKind, ModeKind>>;

export const NOTHING: Selection = { kind: 'none' };

/** The same selection, or nothing if what it points at isn't in the design. */
export function keepSelection(selection: Selection, design: Design): Selection {
  return pointsAtSomething(selection, design) ? selection : NOTHING;
}

/** What is left of a mode when `after` takes the place of `before`. */
export function afterChange(mode: EditorMode, before: Design, after: Design): EditorMode {
  switch (mode.kind) {
    case 'tiles':
      return mode;
    case 'strips':
      return mode.picked && !hasSameStrips(before, after) ? { ...mode, picked: null } : mode;
    case 'adjust': {
      if (after.groups.length === 0) return startOf(mode.kind, after);
      const isThere = (line: PickedLine) => lineIn(indexDesign(after), line) !== null;
      if (mode.picked.every(isThere) && (mode.at?.kind !== 'line' || isThere(mode.at.line))) return mode;
      return { ...mode, picked: mode.picked.filter(isThere), at: null };
    }
    case 'crop': {
      const [was, is] = [before, after].map(({ groups }) => groups.find(({ id }) => id === mode.group));
      if (!is) return startOf(mode.kind, after);
      // With other tiles, there can be nothing at that place any more.
      return mode.at && was?.tiles !== is.tiles ? { ...mode, at: null } : mode;
    }
    default:
      return assertNever(mode);
  }
}

/** Strips have other numbers as soon as anything is different that they run through. */
const hasSameStrips = (a: Design, b: Design): boolean =>
  a.palette === b.palette && a.groups === b.groups && a.links === b.links;

/** Only tiles can be selected, so nothing happens in another mode. */
export const withSelection = (mode: EditorMode, selection: Selection, design: Design): EditorMode =>
  mode.kind === 'tiles' ? { ...mode, selection: keepSelection(selection, design) } : mode;

/** As it is when someone goes there with this selection. Without tiles on the canvas, the tools lead back to the palette. */
export function startOf(kind: ModeKind, design: Design, selection: Selection = NOTHING): EditorMode {
  switch (kind) {
    case 'tiles':
      return { kind, selection: NOTHING };
    case 'strips':
      return { kind, picked: null };
    case 'adjust':
      return design.groups.length > 0 ? { kind, ...NO_LINES } : startOf('tiles', design);
    case 'crop': {
      const group = selection.kind === 'group' ? selection.group : largestGroup(design)?.id;
      return group ? { kind, group, at: null } : startOf('tiles', design);
    }
    default:
      return assertNever(kind);
  }
}

/** The first of them, if several have as many tiles. */
const largestGroup = ({ groups }: Design): Group | undefined =>
  groups.reduce<Group | undefined>(
    (largest, group) => (largest && largest.tiles.length >= group.tiles.length ? largest : group),
    undefined,
  );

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
    case 'gap':
      return gapAt(index, selection.edge) !== null;
    case 'seam': {
      const { group, picked } = selection;
      const isJoined = (edge: EdgeRef) => index.partner(edge)?.isLink === false;
      const isIn = ({ tile }: EdgeRef) => index.tile(tile).group.id === group;
      return index.hasGroup(group) && picked.every((edge) => isJoined(edge) && isIn(edge));
    }
    case 'paletteEdge':
      return defHasEdge(index, selection.def, selection.edge);
    default:
      return assertNever(selection);
  }
}
