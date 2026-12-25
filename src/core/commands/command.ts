import type { EdgeIndex, GroupId, TileDefId } from '../brand.ts';
import type { Affine } from '../geometry/space.ts';
import type { ColorGroup, Crop, EdgeRef, Join, StripSettings } from '../model/design.ts';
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
      /** The group of the moving edge comes to lie against the fixed one, and the two groups become one. */
      readonly kind: 'joinEdges';
      readonly fixed: EdgeRef;
      /** From the palette: add a copy, already joined. */
      readonly moving: EdgeRef | { readonly def: TileDefId; readonly edge: EdgeIndex };
    }
  /** Glues two edges where they are. Nothing moves, and groups stay as they are. */
  | { readonly kind: 'linkEdges'; readonly link: Join }
  /** A link just goes. A join takes others along, if it takes more to split the group in two. */
  | { readonly kind: 'breakEdge'; readonly edge: EdgeRef }
  /** Joins the edges of each group that lie on each other. Tiles with rounded sizes can have missed some. */
  | { readonly kind: 'joinTouching' }
  | { readonly kind: 'inferMotifs' | 'clearCanvas' }
  | { readonly kind: 'setCrop'; readonly crop: Crop }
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
    /** No tile on the canvas has an inferred motif. */
    | 'nothingToInfer';
};
