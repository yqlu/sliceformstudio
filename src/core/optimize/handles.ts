import { assertNever, defined, ok, type Result } from '../brand.ts';
import { apply, type Point } from '../geometry/space.ts';
import { midpoint } from '../geometry/vector.ts';
import type { Design } from '../model/design.ts';
import { indexDesign } from '../model/designIndex.ts';
import type { CustomTemplate } from '../model/tile.ts';
import type { Stop } from '../pattern/strand.ts';
import type { FreeVariable, SegmentRef } from './constraint.ts';
import { asDesigned, type ConstraintProblem, type LocatedSegment, locate } from './trial.ts';

/** A point the user can click to let the optimizer move it. */
export interface Handle {
  readonly variable: FreeVariable;
  readonly at: Point<'canvas'>;
}

/**
 * What can be varied to change a segment: the motif's angle, or on a Custom motif the control points at both
 * ends of the straight piece that the segment is on. None if that piece runs from edge to edge.
 */
export function handlesOf(design: Design, segment: SegmentRef): Result<readonly Handle[], ConstraintProblem> {
  const located = locate(asDesigned(indexDesign(design)), segment);
  if (!located.ok) return located;
  const { strand, ends, toCanvas } = located.value;
  return ok(
    offeredVariables(located.value, segment).map(({ variable, stop }) => ({
      variable,
      // A straight strand has no corner that stands for its angle.
      at: stop === null ? midpoint(ends) : apply(toCanvas, defined(strand.stops[stop], 'stop').point),
    })),
  );
}

interface Offer {
  readonly variable: FreeVariable;
  /** Where to draw it on the strand. */
  readonly stop: number | null;
}

export function offeredVariables(
  { def, strand: { stops, template } }: LocatedSegment,
  segment: SegmentRef,
): readonly Offer[] {
  const { motif } = def;
  switch (motif.kind) {
    case 'none':
    case 'infer':
      return [];
    case 'star':
    case 'rosette':
    case 'extendedRosette':
    case 'hankin':
      return [{ variable: { kind: 'motifAngle', def: def.id }, stop: nearestCorner(stops, segment) }];
    case 'custom': {
      const index = defined(template, 'template of a custom strand');
      const { symmetry } = defined(motif.templates[index], 'template');
      const corners = stops.slice(1, -1).filter((stop) => !stop.crossing).length;
      return straightPieceEnds(stops, segment).flatMap(({ corner, stop }): Offer[] => {
        const point = controlPointAt(corner, corners, symmetry);
        if (point < 0) return [];
        return [{ variable: { kind: 'controlPoint', def: def.id, template: index, point }, stop }];
      });
    }
    default:
      return assertNever(motif);
  }
}

export const sameVariable = (a: FreeVariable, b: FreeVariable): boolean =>
  a.def === b.def &&
  (a.kind === 'controlPoint'
    ? b.kind === 'controlPoint' && a.template === b.template && a.point === b.point
    : b.kind === 'motifAngle');

/** The first or the last corner of the strand, whichever is on the segment's side. */
function nearestCorner(stops: readonly Stop[], { from, to }: SegmentRef): number | null {
  const last = stops.length - 1;
  // An end of the strand that no other strand shares counts as a corner here.
  const firstCorner = stops.findIndex((stop, i) => i > 0 && !stop.crossing);
  const lastCorner = stops.findLastIndex((stop, i) => i < last && !stop.crossing);
  const corner = from + to < firstCorner + lastCorner ? firstCorner : lastCorner;
  return corner < 0 ? null : corner;
}

/** The corners before and after a segment. Corner 0 is the start of the strand. */
function straightPieceEnds(stops: readonly Stop[], { from, to }: SegmentRef) {
  const last = stops.length - 1;
  const before = stops.findLastIndex((stop, i) => i <= from && (!stop.crossing || i === 0));
  const after = stops.findIndex((stop, i) => i >= to && (!stop.crossing || i === last));
  const corner = stops.slice(0, before).filter((stop, i) => !stop.crossing || i === 0).length;
  return [
    { corner, stop: before },
    { corner: corner + 1, stop: after },
  ];
}

/**
 * The control point behind a corner of the drawn strand, or -1 for the ends of the strand. The corners are
 * counted from 1. With mirroring, a corner has the same point as the one that is as far from the other end.
 *
 * With mirrorExtend the last point aims at a corner in the middle, which both halves share. If the halves lie
 * on one line there is no such corner. No corner belongs to that point then.
 */
function controlPointAt(corner: number, corners: number, symmetry: CustomTemplate['symmetry']): number {
  switch (symmetry) {
    case 'none':
      return corner <= corners ? corner - 1 : -1;
    case 'mirrorTruncate':
    case 'mirrorExtend':
      return Math.min(corner, corners + 1 - corner) - 1;
    default:
      return assertNever(symmetry);
  }
}
