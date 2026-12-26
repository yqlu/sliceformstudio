import { assertNever, type TileDefId } from '../brand.ts';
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

type OneSegment<S> = readonly [S];
type TwoSegments<S> = readonly [S, S];

/** What someone wants of one or two segments. `S` says which those are. */
export type Wish<S> = { readonly weight: number } & (
  | {
      readonly kind: 'parallel' | 'perpendicular' | 'collinear' | 'equalLength' | 'bisect';
      readonly segments: TwoSegments<S>;
    }
  | {
      readonly kind: 'keepGradient' | 'keepLength';
      readonly segments: OneSegment<S>;
      readonly original: number;
    }
  | { readonly kind: 'keepAngle'; readonly segments: TwoSegments<S>; readonly original: number }
  | { readonly kind: 'gradientOf' | 'lengthOf'; readonly segments: OneSegment<S>; readonly target: number }
  | {
      readonly kind: 'angleOf' | 'lengthRatio' | 'lengthDifference';
      readonly segments: TwoSegments<S>;
      readonly target: number;
    }
);

/**
 * vary: the points this constraint lets move, empty for the keep* kinds. The optimizer varies the union.
 * collinear measures against a segment with nothing in vary, else the line through both midpoints.
 */
export type Constraint = Wish<SegmentRef> & { readonly vary: readonly FreeVariable[] };
export type ConstraintKind = Constraint['kind'];

/** The same wish for other segments, or for the same ones in another form. */
export function withSegments<S, T>(wish: Wish<S>, change: (segment: S) => T): Wish<T> {
  switch (wish.kind) {
    case 'keepGradient':
    case 'keepLength':
    case 'gradientOf':
    case 'lengthOf':
      return { ...wish, segments: [change(wish.segments[0])] };
    case 'parallel':
    case 'perpendicular':
    case 'collinear':
    case 'equalLength':
    case 'bisect':
    case 'keepAngle':
    case 'angleOf':
    case 'lengthRatio':
    case 'lengthDifference':
      return { ...wish, segments: [change(wish.segments[0]), change(wish.segments[1])] };
    default:
      return assertNever(wish);
  }
}
