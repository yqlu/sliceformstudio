import type { ColorGroupId, EdgeIndex, GroupId, HexColor, StrandIndex, TileDefId, TileId } from '../brand.ts';
import type { RingSize, RingVector, RotationStep } from '../exact/ring.ts';
import type { Affine, Point } from '../geometry/space.ts';
import type { StrandSpec, TileDef } from './tile.ts';

/** A flat piece: tiles joined edge to edge that move together. Read placement and joins through DesignIndex. */
export type Group = MeasuredGroup | ExactGroup;
interface GroupBase {
  readonly id: GroupId;
  /** Free placement by mouse, so always floating point. */
  readonly toCanvas: Affine<'group', 'canvas'>;
  /** What is left of the group. It stays in its place whatever happens to the tiles. */
  readonly crop: Crop | null;
}
export interface MeasuredGroup extends GroupBase {
  readonly kind: 'measured';
  readonly tiles: readonly MeasuredTile[];
  readonly joins: readonly Join[];
}
export interface ExactGroup extends GroupBase {
  readonly kind: 'exact';
  readonly ring: RingSize;
  /**
   * Joins are derived: two edges are joined if one ends where the other starts and the other way round. So no two
   * edges may run from the same place to the same place, as they would where tiles are stacked.
   */
  readonly tiles: readonly ExactTile[];
}
interface TileBase {
  readonly id: TileId;
  readonly def: TileDefId;
  /**
   * Strands of this copy only, in place of the definition's: the result of the Infer command, or strands a
   * version 0.2 file stored for one placed tile. An empty list says that inferring was tried and gave none.
   */
  readonly ownStrands?: readonly StrandSpec[];
}
export interface MeasuredTile extends TileBase {
  readonly toGroup: Affine<'tile', 'group'>;
}
export interface ExactTile extends TileBase {
  /** The direction of edge 0 in the group, in steps of 180°/Q. */
  readonly rotation: RotationStep;
  /** In units of 1/D of an edge. */
  readonly vertex0: RingVector;
}

export interface EdgeRef {
  readonly tile: TileId;
  readonly edge: EdgeIndex;
}
export interface Join {
  readonly a: EdgeRef;
  readonly b: EdgeRef;
}
export interface StrandRef {
  readonly tile: TileId;
  readonly strand: StrandIndex;
}

/** A stretch of a strand, by length: 0 is the start of the strand and 1 its end. */
export type StrandPart = readonly [from: number, to: number];

/** A strand that a painted strip runs through. */
export interface PaintedStrand extends StrandRef {
  /**
   * Which stretch of it, if not all. A crop line can cut a strand into pieces that belong to different strips.
   */
  readonly part?: StrandPart;
}

export interface Crop {
  /** A convex polygon. On the screen, it is to the left of the way from one corner to the next. */
  readonly corners: readonly Point<'group'>[];
  /** Turned off, the crop does nothing but keep its corners. */
  readonly isOn: boolean;
}

export interface ColorGroup {
  readonly id: ColorGroupId;
  readonly color: HexColor;
  /** Each strip is named by the strands it ran through. */
  readonly strips: readonly (readonly PaintedStrand[])[];
}

export interface StripSettings {
  /** px */
  readonly thickness: number;
  /** edge units */
  readonly extension: number;
  readonly outline: boolean;
  /** px on the sheet */
  readonly stripHeight: number;
  readonly widthFactor: number;
  readonly interSpacing: number;
  readonly printWidth: number;
  readonly printHeight: number;
}

/** The whole saved document. Plain JSON: no DOM nodes, cycles, class instances or derived geometry. */
export interface Design {
  readonly palette: readonly TileDef[];
  /** Array order is paint order. */
  readonly groups: readonly Group[];
  /**
   * Edges that are glued although they are apart in the drawing, as in the net of a cube, of one group or of two. The
   * order decides which strips are traced first, see Surface.
   */
  readonly links: readonly Join[];
  /** Each color is there once. */
  readonly colors: readonly ColorGroup[];
  readonly settings: StripSettings;
}

export const DEFAULT_SETTINGS: StripSettings = {
  thickness: 5,
  extension: 0.3,
  outline: true,
  stripHeight: 15,
  widthFactor: 1.2,
  interSpacing: 15,
  printWidth: 2880,
  printHeight: 1620,
};

export const EMPTY_DESIGN: Design = {
  palette: [],
  groups: [],
  links: [],
  colors: [],
  settings: DEFAULT_SETTINGS,
};
