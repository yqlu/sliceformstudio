import type { Degrees, EdgeIndex, Radians, TileDefId } from '../brand.ts';
import type { ExactLength, PiFraction } from '../exact/ring.ts';
import type { Point } from '../geometry/space.ts';

/**
 * Tile frame: origin = mean of the vertices (not the area centroid). Vertices go round clockwise, as y points down.
 * Edge i runs from vertex i to vertex i+1. Edge 0 points along -x for 'regular' and +x for 'exact'.
 * If a recognized shape sits differently in a legacy file, the difference goes into the rotation of placed tiles and
 * into the definition's `turn`.
 */
export type TileShape = RegularShape | ExactShape | MeasuredShape;
export interface RegularShape {
  readonly kind: 'regular';
  readonly sides: number;
}
export interface ExactShape {
  readonly kind: 'exact';
  /** Interior angles. angles[i] is the corner at vertex i. */
  readonly angles: readonly PiFraction[];
  /** lengths[i] is edge i. */
  readonly lengths: readonly ExactLength[];
}
export interface MeasuredShape {
  readonly kind: 'measured';
  readonly vertices: readonly Point<'tile'>[];
}

/** The recipe for a tile's strands. */
export type Motif =
  | DrawnMotif
  /** Each copy continues the strands of the tiles that it is joined or linked to. */
  | { readonly kind: 'infer' };

/** One that says all by itself, so that every copy of a tile has the same strands. */
export type DrawnMotif =
  | { readonly kind: 'none' }
  | { readonly kind: 'star'; readonly angle: Degrees; readonly depth: number }
  | { readonly kind: 'rosette'; readonly angle: Degrees; readonly depth: number }
  | { readonly kind: 'extendedRosette'; readonly angle: Degrees; readonly depth: number }
  | { readonly kind: 'hankin'; readonly angle: Degrees; readonly offset: number }
  /** A tile whose templates were all deleted is valid and has no strands. */
  | { readonly kind: 'custom'; readonly templates: readonly CustomTemplate[] };

/**
 * mirrorExtend: both halves are extended until they meet. mirrorTruncate: both halves stop at their last
 * control point. The legacy app calls these mirrorCrop and mirrorNoCrop.
 */
export type TemplateSymmetry = 'mirrorExtend' | 'mirrorTruncate' | 'none';

export interface CustomTemplate {
  /** 'every' = edges i in 0..n-1 with (i - start) % interval === 0, each paired with (i + span) mod n. */
  readonly edges:
    | { readonly kind: 'every'; readonly interval: number; readonly start: number; readonly span: number }
    | { readonly kind: 'manual'; readonly pairs: readonly EdgePair[] };
  /** -0.5 … 0.5, from the middle of the edge towards its first vertex. */
  readonly startOffset: number;
  readonly endOffset: number;
  readonly symmetry: TemplateSymmetry;
  readonly controlPoints: readonly Point<'edge'>[];
}
export interface EdgePair {
  readonly start: EdgeIndex;
  readonly end: EdgeIndex;
  readonly flipped: boolean;
}

/** Where a strand starts or ends. */
export interface SpecEnd {
  readonly edge: EdgeIndex;
  /** 1 at the first vertex of the edge and 0 at the second. */
  readonly proportion: number;
  /**
   * Between the strand and the edge. Only there if the strand bends right at the edge, so that its last piece doesn't tell
   * how it goes on.
   */
  readonly angle?: Radians;
}

/** A strand by where it starts and ends and how it runs, before it is placed on the edges of a tile. */
export interface StrandSpec {
  readonly start: SpecEnd;
  readonly end: SpecEnd;
  readonly path:
    | {
        readonly kind: 'edgeRelative';
        readonly points: readonly Point<'edge'>[];
        readonly symmetry: TemplateSymmetry;
      }
    /** Corners between the two ends. */
    | { readonly kind: 'absolute'; readonly points: readonly Point<'tile'>[] };
  /** Index into a custom motif's templates, for the optimizer. */
  readonly template?: number;
}

export interface TileDef {
  readonly id: TileDefId;
  readonly shape: TileShape;
  readonly motif: Motif;
  /** How far the tile was turned in the palette of an old file, clockwise. `uprightTurn` says how it is turned now. */
  readonly turn?: Radians;
}

export interface DrawnDef extends TileDef {
  readonly motif: DrawnMotif;
}
/** The others have different strands in each place, see strandsIn. */
export const isDrawn = (def: TileDef): def is DrawnDef => def.motif.kind !== 'infer';
