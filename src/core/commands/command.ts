import type { EdgeIndex, GroupId, Result, TileDefId } from '../brand.ts';
import type { Affine } from '../geometry/space.ts';
import type { ColorGroup, Crop, Design, EdgeRef, Join, StripSettings } from '../model/design.ts';
import type { Motif, TileDef } from '../model/tile.ts';

export type Command =
  | { readonly kind: 'addTileDef'; readonly def: TileDef }
  | { readonly kind: 'duplicateTileDef' | 'deleteTileDef'; readonly def: TileDefId }
  | {
      readonly kind: 'setMotifs';
      readonly motifs: readonly { readonly def: TileDefId; readonly motif: Motif }[];
    }
  /** The middle of the tile goes to the origin of `at`, turned like its definition. */
  | { readonly kind: 'placeTile'; readonly def: TileDefId; readonly at: Affine<'group', 'canvas'> }
  /**
   * Go from where the group is now, because its origin can be anywhere: that of a new exact group is a corner of its
   * first tile.
   */
  | { readonly kind: 'transformGroup'; readonly group: GroupId; readonly toCanvas: Affine<'group', 'canvas'> }
  /** What is later in the list covers what is earlier: groups on the canvas, and tiles in a group. */
  | { readonly kind: 'bringToFront'; readonly group: GroupId }
  /** A copy takes along everything that is linked to the group, and the one of the group itself comes last. */
  | { readonly kind: 'copyGroup'; readonly group: GroupId }
  | { readonly kind: 'deleteGroup'; readonly group: GroupId }
  | {
      /**
       * The group of the moving edge comes to lie against the fixed one, and the two groups become one. It has the crop of
       * the larger one, if that has any, turned off.
       */
      readonly kind: 'joinEdges';
      readonly fixed: EdgeRef;
      /** From the palette: add a copy, already joined. */
      readonly moving: EdgeRef | { readonly def: TileDefId; readonly edge: EdgeIndex };
      /** Otherwise it is refused if tiles of two exact groups would overlap. */
      readonly mayOverlap?: boolean;
    }
  /** Glues two edges where they are. Nothing moves, and groups stay as they are. */
  | { readonly kind: 'linkEdges'; readonly link: Join }
  /**
   * A link just goes. A join takes others along, if it takes more to split the group in two. Each part has the crop of the
   * group in the same place, turned off.
   */
  | { readonly kind: 'breakEdge'; readonly edge: EdgeRef }
  /** Splits a group at all of these joined edges, and at no others. For crops, it is like `breakEdge`. */
  | { readonly kind: 'breakSeam'; readonly edges: readonly EdgeRef[] }
  /** Joins the edges of each group that lie on each other. Tiles with rounded sizes can have missed some. */
  | { readonly kind: 'joinTouching' }
  | { readonly kind: 'clearCanvas' }
  | { readonly kind: 'setCrop'; readonly group: GroupId; readonly crop: Crop | null }
  | { readonly kind: 'setColors'; readonly colors: readonly ColorGroup[] }
  | { readonly kind: 'setSettings'; readonly settings: Partial<StripSettings> };

export type CommandError = {
  readonly kind:
    | 'notFound'
    | 'tileDefInUse'
    | 'edgeLengthMismatch'
    /** One of the two edges has a partner. An edge has at most one. */
    | 'edgeAlreadyJoined'
    /** Both edges are in one group, so none of them can move to the other. They can only be linked. */
    | 'alreadyConnected'
    /** The edge to break has no partner. */
    | 'notJoined'
    /** The tiles on both sides of an edge to break are connected in another way too. */
    | 'stillConnected'
    /** Fewer than three corners for a crop, or all on one line. */
    | 'noCropArea'
    /** A group would have a crop that is on, and links. A crop is an outline on the flat drawing, and linked edges have none. */
    | 'croppedAndLinked'
    /** Tiles of the two groups would cover a common area. */
    | 'tilesWouldOverlap';
};

/** What joining groups or taking one apart did to crops, without anybody asking for it. */
export type CropChange =
  /** Nothing is cropped any more, but every crop is still there. */
  | 'turnedOff'
  /** Both groups had one, and only that of the larger group is left, turned off. */
  | 'oneIsLeft'
  /** Only the smaller group had one, and it is gone. */
  | 'noneIsLeft'
  /** Both are equally large, only the one that moved had one, and it is gone. */
  | 'noneOfEqualIsLeft';

/** What came of commands. */
export type Outcome = Result<Design, CommandError> & { readonly cropChange?: CropChange | null };
