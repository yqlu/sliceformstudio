import { err, ok, type Result, type StrandIndex, type TileDefId } from '../brand.ts';
import { type Affine, apply } from '../geometry/space.ts';
import type { Line } from '../geometry/vector.ts';
import type { DesignIndex } from '../model/designIndex.ts';
import { type DrawnDef, isDrawn } from '../model/tile.ts';
import { generateStrands } from '../pattern/generate.ts';
import { type Stop, stopsOf } from '../pattern/strand.ts';
import type { FreeVariable, SegmentRef } from './constraint.ts';

/** Why a constraint can't be measured. Editing a motif or a tile can cause it after the constraint was made. */
export type ConstraintProblem =
  /** The tile, the strand or its stops don't exist. */
  | { readonly kind: 'missingSegment'; readonly segment: SegmentRef }
  /** There is a corner between the two ends. */
  | { readonly kind: 'bentSegment'; readonly segment: SegmentRef }
  /** The tile is inferred, so its strands continue those next to it and have nothing of their own that could be changed. */
  | { readonly kind: 'notFromMotif'; readonly segment: SegmentRef }
  | { readonly kind: 'missingVariable'; readonly variable: FreeVariable }
  /** Bisect needs segments that cross. These don't, or one ends on the other. */
  | { readonly kind: 'cannotBisect' }
  /** The target or the weight isn't one, or the result is infinite. */
  | { readonly kind: 'notANumber' };

/** A design seen with other motifs in some of its definitions. The design itself stays as it is. */
export interface Trial {
  readonly index: DesignIndex;
  readonly replaced: ReadonlyMap<TileDefId, Replacement>;
}
export interface Replacement {
  readonly def: DrawnDef;
  /** The number that each strand of the design has here. See followStrands. */
  readonly places: readonly StrandIndex[];
}

export const asDesigned = (index: DesignIndex): Trial => ({ index, replaced: new Map() });

export interface StrandStops {
  readonly stops: readonly Stop[];
  readonly template: number | undefined;
}
const stopsByDef = new WeakMap<DrawnDef, readonly StrandStops[]>();

/** Every strand of a definition, as the stops that segments are counted in. */
export function strandStops(def: DrawnDef): readonly StrandStops[] {
  let strands = stopsByDef.get(def);
  if (!strands) {
    strands = generateStrands(def).map((strand) => ({ stops: stopsOf(strand), template: strand.template }));
    stopsByDef.set(def, strands);
  }
  return strands;
}

export interface LocatedSegment {
  readonly def: DrawnDef;
  readonly strand: StrandStops;
  readonly ends: Line<'canvas'>;
  readonly toCanvas: Affine<'tile', 'canvas'>;
}

/** As drawn on the canvas. Across a link that says nothing about the paper. */
export function locate(
  { index, replaced }: Trial,
  segment: SegmentRef,
): Result<LocatedSegment, ConstraintProblem> {
  const { strand: ref, from, to } = segment;
  if (!index.hasTile(ref.tile)) return err({ kind: 'missingSegment', segment });
  const placed = index.tile(ref.tile);
  if (!isDrawn(placed.def)) return err({ kind: 'notFromMotif', segment });
  const replacement = replaced.get(placed.def.id);
  const def = replacement?.def ?? placed.def;
  const strand = strandStops(def)[replacement?.places[ref.strand] ?? ref.strand];
  const first = strand?.stops[from];
  const last = strand?.stops[to];
  if (!strand || !first || !last || from >= to) return err({ kind: 'missingSegment', segment });
  if (!strand.stops.slice(from + 1, to).every((stop) => stop.crossing)) {
    return err({ kind: 'bentSegment', segment });
  }
  const toCanvas = index.toCanvas(placed);
  return ok({ def, strand, ends: [apply(toCanvas, first.point), apply(toCanvas, last.point)], toCanvas });
}
