import type { TileDefId } from '../brand.ts';
import type { StrandRef } from '../model/design.ts';

/**
 * from < to index the strand's stops (see stopsOf): both ends, corners and crossings merged in order,
 * neighbouring duplicates dropped. Every stop strictly between them must be a crossing.
 */
export interface SegmentRef {
  readonly strand: StrandRef;
  readonly from: number;
  readonly to: number;
}

export type FreeVariable =
  | { readonly kind: 'motifAngle'; readonly def: TileDefId }
  | {
      readonly kind: 'controlPoint';
      readonly def: TileDefId;
      readonly template: number;
      readonly point: number;
    };

type OneSegment = readonly [SegmentRef];
type TwoSegments = readonly [SegmentRef, SegmentRef];

/**
 * vary: the points this constraint lets move, empty for the keep* kinds. The optimizer varies the union.
 * collinear measures against a segment with nothing in vary, else the line through both midpoints.
 */
export type Constraint = { readonly weight: number; readonly vary: readonly FreeVariable[] } & (
  | {
      readonly kind: 'parallel' | 'perpendicular' | 'collinear' | 'equalLength' | 'bisect';
      readonly segments: TwoSegments;
    }
  | { readonly kind: 'keepGradient' | 'keepLength'; readonly segments: OneSegment; readonly original: number }
  | { readonly kind: 'keepAngle'; readonly segments: TwoSegments; readonly original: number }
  | { readonly kind: 'gradientOf' | 'lengthOf'; readonly segments: OneSegment; readonly target: number }
  | {
      readonly kind: 'angleOf' | 'lengthRatio' | 'lengthDifference';
      readonly segments: TwoSegments;
      readonly target: number;
    }
);
export type ConstraintKind = Constraint['kind'];
